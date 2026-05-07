import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { withDbRetry } from './e2e-retry-db';

const e2eDbResetAllowed = process.env.E2E_ALLOW_DB_RESET === 'true';
// DB cleanup + register-foundation + queue/redis can exceed 30s on busy machines.
jest.setTimeout(120000);

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@test.example`;
}

async function cleanAuthRelatedTables(prisma: PrismaService): Promise<void> {
  await prisma.eventLog.deleteMany();
  await prisma.event.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.activityLog.deleteMany();
  await prisma.invite.deleteMany();
  await prisma.rule.deleteMany();
  await prisma.user.deleteMany();
  await prisma.organization.deleteMany();
}

const describeEventsE2e = e2eDbResetAllowed ? describe : describe.skip;

describeEventsE2e('Events Controller (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;

  beforeAll(async () => {
    process.env.MAIL_DISABLED = 'true';
    process.env.NODE_ENV = 'test';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    prisma = moduleFixture.get(PrismaService);
    await app.init();
  });

  afterAll(async () => {
    if (prisma) {
      await withDbRetry(() => cleanAuthRelatedTables(prisma));
    }
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    await withDbRetry(async () => {
      await cleanAuthRelatedTables(prisma);

      const reg = await request(app.getHttpServer())
        .post('/auth/register-foundation')
        .send({
          organizationName: 'Events E2E Org',
          email: uniqueEmail('events-e2e'),
          password: 'password12',
        })
        .expect(201);

      token = (reg.body.accessToken ?? reg.body.data?.accessToken) as string;
      expect(token).toBeDefined();
    });
  });

  it('GET /events/event-types returns predefined event types', async () => {
    const res = await request(app.getHttpServer())
      .get('/events/event-types')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0]).toHaveProperty('id');
    expect(res.body.data[0]).toHaveProperty('name');
  });

  it('GET /events/not-a-uuid returns 400', async () => {
    await request(app.getHttpServer())
      .get('/events/not-a-uuid')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  });

  it('GET /events/my returns current user paginated events', async () => {
    const eventType = await prisma.eventType.findFirst();
    expect(eventType).toBeDefined();

    await request(app.getHttpServer())
      .post('/events')
      .set('Authorization', `Bearer ${token}`)
      .send({
        payload: { source: 'events-e2e' },
        eventTypeId: eventType!.id,
      })
      .expect(201);

    const mine = await request(app.getHttpServer())
      .get('/events/my')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(mine.body.data).toHaveProperty('data');
    expect(mine.body.data).toHaveProperty('total');
    expect(Array.isArray(mine.body.data.data)).toBe(true);
    expect(mine.body.data.total).toBeGreaterThanOrEqual(1);
  });

  it('GET /events/:id returns a single event', async () => {
    const eventType = await prisma.eventType.findFirst();
    expect(eventType).toBeDefined();

    const created = await request(app.getHttpServer())
      .post('/events')
      .set('Authorization', `Bearer ${token}`)
      .send({
        payload: { source: 'events-e2e-one' },
        eventTypeId: eventType!.id,
      })
      .expect(201);

    const eventId = created.body.data.id as string;
    const one = await request(app.getHttpServer())
      .get(`/events/${eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(one.body.data.id).toBe(eventId);
    expect(one.body.data).toHaveProperty('eventType');
    expect(one.body.data).toHaveProperty('user');
  });
});
