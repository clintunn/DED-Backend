import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { withDbRetry } from './e2e-retry-db';
import { NotificationStatus, Priority } from '../generated/prisma/enums';

const e2eDbResetAllowed = process.env.E2E_ALLOW_DB_RESET === 'true';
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

const describeDashboardMetricsE2e = e2eDbResetAllowed ? describe : describe.skip;

describeDashboardMetricsE2e('Dashboard metrics contracts (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orgAdminToken: string;
  let orgUserToken: string;
  let otherOrgAdminToken: string;
  let orgUserId: string;
  let orgId: string;
  let otherOrgId: string;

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

      const orgAdminReg = await request(app.getHttpServer())
        .post('/auth/register-foundation')
        .send({
          organizationName: 'Dashboard Org',
          email: uniqueEmail('dashboard-admin'),
          password: 'password12',
        })
        .expect(201);

      orgAdminToken = orgAdminReg.body.data.accessToken as string;
      orgId = orgAdminReg.body.data.organization.id as string;

      const otherAdminReg = await request(app.getHttpServer())
        .post('/auth/register-foundation')
        .send({
          organizationName: 'Other Dashboard Org',
          email: uniqueEmail('dashboard-other-admin'),
          password: 'password12',
        })
        .expect(201);

      otherOrgAdminToken = otherAdminReg.body.data.accessToken as string;
      otherOrgId = otherAdminReg.body.data.organization.id as string;

      const invite = await request(app.getHttpServer())
        .post('/invites')
        .set('Authorization', `Bearer ${orgAdminToken}`)
        .send({
          email: uniqueEmail('dashboard-user'),
          role: 'USER',
        })
        .expect(201);

      const invited = await request(app.getHttpServer())
        .post('/invites/accept')
        .send({
          token: invite.body.data.token,
          password: 'password12',
        })
        .expect(201);

      orgUserToken = invited.body.data.accessToken as string;
      orgUserId = invited.body.data.user.id as string;
    });
  });

  it('requires auth for dashboard endpoints', async () => {
    await request(app.getHttpServer()).get('/events').expect(401);
    await request(app.getHttpServer()).get('/notification').expect(401);
    await request(app.getHttpServer()).get('/monitor/status').expect(401);
  });

  it('GET /events returns paginated shape with scoped total', async () => {
    const eventType = await prisma.eventType.findFirstOrThrow();

    await prisma.event.createMany({
      data: [
        {
          payload: { source: 'org-user-1' },
          eventTypeId: eventType.id,
          userId: orgUserId,
          organizationId: orgId,
        },
        {
          payload: { source: 'org-user-2' },
          eventTypeId: eventType.id,
          userId: orgUserId,
          organizationId: orgId,
        },
        {
          payload: { source: 'other-org' },
          eventTypeId: eventType.id,
          userId: (await prisma.user.findFirstOrThrow({ where: { organizationId: otherOrgId } })).id,
          organizationId: otherOrgId,
        },
      ],
    });

    const userRes = await request(app.getHttpServer())
      .get('/events?page=1&limit=1')
      .set('Authorization', `Bearer ${orgUserToken}`)
      .expect(200);

    expect(userRes.body.data).toEqual(
      expect.objectContaining({
        page: 1,
        limit: 1,
        total: 2,
      }),
    );
    expect(Array.isArray(userRes.body.data.data)).toBe(true);
    expect(userRes.body.data.data).toHaveLength(1);

    const adminRes = await request(app.getHttpServer())
      .get('/events?page=1&limit=10')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);

    expect(adminRes.body.data.total).toBe(2);
    expect(adminRes.body.data.data.every((event: { organizationId: string }) => event.organizationId === orgId)).toBe(true);
  });

  it('GET /notification returns expected notification fields with org/user scoping', async () => {
    const otherOrgUserId = (
      await prisma.user.findFirstOrThrow({ where: { organizationId: otherOrgId } })
    ).id;

    await prisma.notification.create({
      data: {
        message: 'User notification',
        organizationId: orgId,
        userId: orgUserId,
        priority: Priority.HIGH,
        status: NotificationStatus.PENDING,
      },
    });
    await prisma.notification.create({
      data: {
        message: 'Other organization notification',
        organizationId: otherOrgId,
        userId: otherOrgUserId,
        priority: Priority.LOW,
        status: NotificationStatus.SENT,
      },
    });

    const res = await request(app.getHttpServer())
      .get('/notification')
      .set('Authorization', `Bearer ${orgUserToken}`)
      .expect(200);

    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        message: expect.any(String),
        priority: expect.stringMatching(/LOW|MEDIUM|HIGH/),
        status: expect.stringMatching(/PENDING|SENT|FAILED/),
        createdAt: expect.any(String),
      }),
    );
    expect(new Date(res.body.data[0].createdAt).toISOString()).toBe(
      res.body.data[0].createdAt,
    );
  });

  it('GET /monitor/status returns numeric metrics with zero defaults for empty org data', async () => {
    const status = await request(app.getHttpServer())
      .get('/monitor/status')
      .set('Authorization', `Bearer ${otherOrgAdminToken}`)
      .expect(200);

    expect(status.body.data).toEqual(
      expect.objectContaining({
        queue: {
          events: expect.objectContaining({
            waiting: expect.any(Number),
            active: expect.any(Number),
            delayed: expect.any(Number),
            failed: expect.any(Number),
            completed: expect.any(Number),
          }),
        },
        events: {
          stuck: 0,
          failedLastHour: 0,
        },
        notifications: {
          failedLastHour: 0,
        },
        worker: {
          lastEventLogAt: null,
        },
        at: expect.any(String),
      }),
    );
  });
});
