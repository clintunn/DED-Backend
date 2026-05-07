import { NotificationStatus, Priority, Role } from 'generated/prisma/enums';
import { ActionExecutionService } from './action-execution.service';
import {
  ENQUEUE_DOWNSTREAM_JOB,
  RETRY_WEBHOOK_JOB,
} from './event.queue';

describe('ActionExecutionService', () => {
  const queue = {
    add: jest.fn(),
  };

  const mail = {
    sendNotificationEmail: jest.fn(),
  };

  const prisma = {
    eventLog: { create: jest.fn() },
    notification: { create: jest.fn(), update: jest.fn(), createMany: jest.fn() },
    user: { findMany: jest.fn(), findFirst: jest.fn() },
  };

  let service: ActionExecutionService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ActionExecutionService(
      prisma as never,
      mail as never,
      queue as never,
    );
  });

  it('returns unsupported for unknown action type', async () => {
    const result = await service.execute({
      eventId: 'event-1',
      organizationId: 'org-1',
      eventTypeId: 'event-type-1',
      userId: 'user-1',
      actionTypeName: 'unknown.action',
      ruleName: 'rule-1',
    });

    expect(result.outcome).toBe('unsupported');
    expect(result.details).toContain('No executor is registered');
  });

  it('queues downstream job for enqueue.job', async () => {
    const result = await service.execute({
      eventId: 'event-1',
      organizationId: 'org-1',
      eventTypeId: 'event-type-1',
      userId: 'user-1',
      actionTypeName: 'enqueue.job',
      ruleName: 'rule-1',
    });

    expect(result.outcome).toBe('executed');
    expect(queue.add).toHaveBeenCalledWith(
      ENQUEUE_DOWNSTREAM_JOB,
      expect.objectContaining({ eventId: 'event-1', ruleName: 'rule-1' }),
      expect.any(Object),
    );
  });

  it('creates admin notifications and skips email when mail disabled', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: 'admin-1', email: 'a1@example.com' },
      { id: 'admin-2', email: 'a2@example.com' },
    ]);
    prisma.notification.create
      .mockResolvedValueOnce({ id: 'n1' })
      .mockResolvedValueOnce({ id: 'n2' });
    mail.sendNotificationEmail.mockResolvedValue('skipped');

    const result = await service.execute({
      eventId: 'event-1',
      organizationId: 'org-1',
      eventTypeId: 'event-type-1',
      userId: 'user-1',
      actionTypeName: 'notify.admin',
      ruleName: 'rule-1',
    });

    expect(result.outcome).toBe('executed');
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-1', role: Role.ORG_ADMIN },
      select: { id: true, email: true },
    });
    expect(prisma.notification.create).toHaveBeenCalledTimes(2);
    expect(mail.sendNotificationEmail).toHaveBeenCalledTimes(2);
    expect(prisma.notification.update).not.toHaveBeenCalled();
    expect(result.details).toContain('mail off');
  });

  it('marks notification SENT after successful email delivery', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: 'admin-1', email: 'a1@example.com' },
    ]);
    prisma.notification.create.mockResolvedValue({ id: 'n1' });
    mail.sendNotificationEmail.mockResolvedValue('sent');

    await service.execute({
      eventId: 'event-1',
      organizationId: 'org-1',
      eventTypeId: 'event-type-1',
      userId: 'user-1',
      actionTypeName: 'notify.admin',
      ruleName: 'rule-1',
    });

    expect(prisma.notification.update).toHaveBeenCalledWith({
      where: { id: 'n1' },
      data: { status: NotificationStatus.SENT },
    });
  });

  it('notify.user resolves recipient and attempts email delivery', async () => {
    prisma.user.findFirst.mockResolvedValue({ email: 'user@example.com' });
    prisma.notification.create.mockResolvedValue({ id: 'n-user' });
    mail.sendNotificationEmail.mockResolvedValue('skipped');

    const result = await service.execute({
      eventId: 'event-1',
      organizationId: 'org-1',
      eventTypeId: 'event-type-1',
      userId: 'user-1',
      actionTypeName: 'notify.user',
      ruleName: 'rule-1',
    });

    expect(result.outcome).toBe('executed');
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org-1',
        userId: 'user-1',
        message: 'Action "notify.user" triggered by rule "rule-1"',
        priority: Priority.MEDIUM,
        status: NotificationStatus.PENDING,
      },
    });
    expect(mail.sendNotificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        subject: 'Derin: rule-1',
      }),
    );
  });

  it('queues retry job for retry.webhook', async () => {
    const result = await service.execute({
      eventId: 'event-1',
      organizationId: 'org-1',
      eventTypeId: 'event-type-1',
      userId: 'user-1',
      actionTypeName: 'retry.webhook',
      ruleName: 'rule-1',
    });

    expect(result.outcome).toBe('executed');
    expect(queue.add).toHaveBeenCalledWith(
      RETRY_WEBHOOK_JOB,
      expect.objectContaining({ eventId: 'event-1', actionTypeName: 'retry.webhook' }),
      expect.objectContaining({ attempts: 3 }),
    );
  });
});
