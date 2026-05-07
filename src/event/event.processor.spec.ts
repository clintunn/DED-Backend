import { EventStatus } from 'generated/prisma/enums';
import { ActionExecutionService } from './action-execution.service';
import { EventProcessor } from './event.processor';
import { PROCESS_EVENT_JOB } from './event.queue';

describe('EventProcessor', () => {
  const prisma = {
    event: { update: jest.fn() },
    eventLog: { create: jest.fn() },
    rule: { findMany: jest.fn() },
  };
  const actionExecutionService = {
    execute: jest.fn(),
  };

  let processor: EventProcessor;

  beforeEach(() => {
    jest.clearAllMocks();
    processor = new EventProcessor(
      prisma as never,
      actionExecutionService as unknown as ActionExecutionService,
    );
  });

  it('executes actions in order and marks event completed', async () => {
    prisma.rule.findMany.mockResolvedValue([
      {
        name: 'rule-1',
        ruleActions: [
          { actionType: { name: 'notify.user' } },
          { actionType: { name: 'log.event' } },
        ],
      },
    ]);
    actionExecutionService.execute.mockResolvedValue({
      outcome: 'executed',
      details: 'ok',
    });

    await processor.process({
      name: PROCESS_EVENT_JOB,
      data: {
        eventId: 'event-1',
        organizationId: 'org-1',
        eventTypeId: 'event-type-1',
        userId: 'user-1',
      },
    } as never);

    expect(actionExecutionService.execute).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ actionTypeName: 'notify.user' }),
    );
    expect(actionExecutionService.execute).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ actionTypeName: 'log.event' }),
    );
    expect(prisma.event.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'event-1' },
      data: { status: EventStatus.PROCESSING },
    });
    expect(prisma.event.update).toHaveBeenLastCalledWith({
      where: { id: 'event-1' },
      data: { status: EventStatus.COMPLETED },
    });
  });

  it('marks event failed when execution throws', async () => {
    prisma.rule.findMany.mockResolvedValue([
      {
        name: 'rule-1',
        ruleActions: [{ actionType: { name: 'notify.user' } }],
      },
    ]);
    actionExecutionService.execute.mockRejectedValue(new Error('boom'));

    await expect(
      processor.process({
        name: PROCESS_EVENT_JOB,
        data: {
          eventId: 'event-1',
          organizationId: 'org-1',
          eventTypeId: 'event-type-1',
          userId: 'user-1',
        },
      } as never),
    ).rejects.toThrow('boom');

    expect(prisma.event.update).toHaveBeenLastCalledWith({
      where: { id: 'event-1' },
      data: { status: EventStatus.FAILED },
    });
  });
});
