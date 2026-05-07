import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

/** Wipes all users, orgs, invites, etc. Require explicit opt-in so dev DBs are not cleared by mistake. */
const e2eDbResetAllowed = process.env.E2E_ALLOW_DB_RESET === 'true';

async function cleanAuthRelatedTables(prisma: PrismaService): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.eventLog.deleteMany();
    await tx.event.deleteMany();
    await tx.notification.deleteMany();
    await tx.activityLog.deleteMany();
    await tx.invite.deleteMany();
    await tx.rule.deleteMany();
    await tx.user.deleteMany();
    await tx.organization.deleteMany();
  });
}

const describeAuthE2e = e2eDbResetAllowed ? describe : describe.skip;

describeAuthE2e('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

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
      await cleanAuthRelatedTables(prisma);
    }
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    await cleanAuthRelatedTables(prisma);
  });

  it('register-foundation → me → login → duplicate register 409', async () => {
    const registerBody = {
      organizationName: 'E2E Org',
      email: 'e2e-admin@test.example',
      password: 'password12',
    };

    const reg = await request(app.getHttpServer())
      .post('/auth/register-foundation')
      .send(registerBody)
      .expect(201);

    expect(reg.body.accessToken).toBeDefined();
    expect(reg.body.user.email).toBe(registerBody.email);
    expect(reg.body.user.role).toBe('ORG_ADMIN');

    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${reg.body.accessToken as string}`)
      .expect(200);

    expect(me.body.user.email).toBe(registerBody.email);
    expect(me.body.organization.name).toBe(registerBody.organizationName);

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: registerBody.email, password: registerBody.password })
      .expect(201);

    expect(login.body.accessToken).toBeDefined();

    await request(app.getHttpServer())
      .post('/auth/register-foundation')
      .send(registerBody)
      .expect(409);
  });

  it('login with wrong password returns 401', async () => {
    await request(app.getHttpServer())
      .post('/auth/register-foundation')
      .send({
        organizationName: 'E2E Org',
        email: 'e2e-user@test.example',
        password: 'password12',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'e2e-user@test.example', password: 'wrongpass1' })
      .expect(401);
  });

  it('/auth/me without token returns 401', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });

  it('invite: org admin creates invite; invitee accepts; USER cannot create invite', async () => {
    const adminReg = await request(app.getHttpServer())
      .post('/auth/register-foundation')
      .send({
        organizationName: 'Invite Org',
        email: 'e2e-invite-admin@test.example',
        password: 'password12',
      })
      .expect(201);

    const adminToken = adminReg.body.accessToken as string;

    const inv = await request(app.getHttpServer())
      .post('/invites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: 'e2e-invitee@test.example' })
      .expect(201);

    expect(inv.body.token).toBeDefined();

    const accept = await request(app.getHttpServer())
      .post('/invites/accept')
      .send({
        token: inv.body.token as string,
        password: 'password99',
      })
      .expect(201);

    expect(accept.body.user.email).toBe('e2e-invitee@test.example');
    expect(accept.body.user.role).toBe('USER');

    await request(app.getHttpServer())
      .post('/invites')
      .set('Authorization', `Bearer ${accept.body.accessToken as string}`)
      .send({ email: 'e2e-another@test.example' })
      .expect(403);
  });
});
