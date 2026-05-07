import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { withDbRetry } from './e2e-retry-db';

const e2eDbResetAllowed = process.env.E2E_ALLOW_DB_RESET === 'true';
jest.setTimeout(30000);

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

const describeRuleActionE2e = e2eDbResetAllowed ? describe : describe.skip;

describeRuleActionE2e('Rule + Action Controllers (e2e)', () => {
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
          organizationName: 'Rule Action E2E Org',
          email: uniqueEmail('rule-action-e2e'),
          password: 'password12',
        })
        .expect(201);

      token = (reg.body.accessToken ?? reg.body.data?.accessToken) as string;
      expect(token).toBeDefined();
    });
  });

  it('GET /action returns predefined action types', async () => {
    const res = await request(app.getHttpServer()).get('/action').expect(200);

    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0]).toHaveProperty('id');
    expect(res.body.data[0]).toHaveProperty('name');
  });

  it('GET /rule requires authentication', async () => {
    await request(app.getHttpServer()).get('/rule').expect(401);
  });

  it('rule CRUD works for ORG_ADMIN', async () => {
    const eventType = await prisma.eventType.findFirst();
    const actionType = await prisma.actionType.findFirst();

    expect(eventType).toBeDefined();
    expect(actionType).toBeDefined();

    const created = await request(app.getHttpServer())
      .post('/rule')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'E2E rule',
        eventTypeId: eventType!.id,
        actionTypeIds: [actionType!.id],
        isActive: true,
      })
      .expect(201);

    const ruleId = created.body.data.id as string;
    expect(created.body.data.name).toBe('E2E rule');

    const listed = await request(app.getHttpServer())
      .get('/rule')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(Array.isArray(listed.body.data.data)).toBe(true);
    expect(listed.body.data.total).toBeGreaterThanOrEqual(1);

    const one = await request(app.getHttpServer())
      .get(`/rule/${ruleId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(one.body.data.id).toBe(ruleId);

    const updated = await request(app.getHttpServer())
      .patch(`/rule/${ruleId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'E2E rule updated',
        isActive: false,
      })
      .expect(200);
    expect(updated.body.data.name).toBe('E2E rule updated');
    expect(updated.body.data.isActive).toBe(false);

    const removed = await request(app.getHttpServer())
      .delete(`/rule/${ruleId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(removed.body.data.id).toBe(ruleId);
  });

  it('reject second active rule for same event type (409)', async () => {
    const eventType = await prisma.eventType.findFirst();
    const actionTypes = await prisma.actionType.findMany({ take: 2 });

    expect(eventType).toBeDefined();
    expect(actionTypes.length).toBeGreaterThanOrEqual(1);

    const id1 = actionTypes[0]!.id;
    const id2 = actionTypes[1]?.id ?? id1;

    await request(app.getHttpServer())
      .post('/rule')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'First rule',
        eventTypeId: eventType!.id,
        actionTypeIds: [id1],
        isActive: true,
      })
      .expect(201);

    const conflict = await request(app.getHttpServer())
      .post('/rule')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Duplicate active',
        eventTypeId: eventType!.id,
        actionTypeIds: id2 === id1 ? [id1] : [id2],
        isActive: true,
      })
      .expect(409);

    expect(String(conflict.body.message ?? conflict.body?.data)).toContain(
      'active rule',
    );
  });
});
