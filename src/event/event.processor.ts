import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { EventStatus } from 'generated/prisma/enums';
import { PrismaService } from 'src/prisma/prisma.service';
import { ActionExecutionService } from './action-execution.service';
import { EVENTS_QUEUE, PROCESS_EVENT_JOB, ProcessEventJobData } from './event.queue';

@Processor(EVENTS_QUEUE)
export class EventProcessor extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    private readonly actionExecutionService: ActionExecutionService,
  ) {
    super();
  }

  async process(job: Job<ProcessEventJobData>) {
    if (job.name !== PROCESS_EVENT_JOB) {
      return;
    }

    const { eventId, organizationId, eventTypeId } = job.data;

    try {
      await this.prisma.event.update({
        where: { id: eventId },
        data: { status: EventStatus.PROCESSING },
      });

      await this.prisma.eventLog.create({
        data: {
          eventId,
          organizationId,
          message: 'Worker picked event for processing',
        },
      });

      const rules = await this.prisma.rule.findMany({
        where: {
          organizationId,
          eventTypeId,
          isActive: true,
        },
        include: {
          ruleActions: {
            orderBy: { sortOrder: 'asc' },
            include: { actionType: true },
          },
        },
      });

      if (rules.length > 1) {
        throw new Error(
          `Data integrity violation: multiple active rules for organization ${organizationId} and event type ${eventTypeId}`,
        );
      }

      let totalActionsExecuted = 0;
      const [rule] = rules;
      if (rule && rule.ruleActions.length > 0) {
        for (const ruleAction of rule.ruleActions) {
          await this.executeAction(
            eventId,
            organizationId,
            eventTypeId,
            job.data.userId,
            ruleAction.actionType.name,
            rule.name,
          );
          totalActionsExecuted += 1;
        }
      }

      await this.prisma.event.update({
        where: { id: eventId },
        data: { status: EventStatus.COMPLETED },
      });

      await this.prisma.eventLog.create({
        data: {
          eventId,
          organizationId,
          message: `Processing completed. Ran ${rule ? 1 : 0} active rule(s); executed ${totalActionsExecuted} action(s).`,
        },
      });

      await this.emitRealtimeStatus(eventId, EventStatus.COMPLETED);
    } catch (error) {
      await this.prisma.event.update({
        where: { id: eventId },
        data: { status: EventStatus.FAILED },
      });
      await this.prisma.eventLog.create({
        data: {
          eventId,
          organizationId,
          message: `Processing failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        },
      });
      await this.emitRealtimeStatus(eventId, EventStatus.FAILED);
      throw error;
    }
  }

  private async executeAction(
    eventId: string,
    organizationId: string,
    eventTypeId: string,
    userId: string,
    actionTypeName: string,
    ruleName: string,
  ) {
    const result = await this.actionExecutionService.execute({
      eventId,
      organizationId,
      eventTypeId,
      userId,
      actionTypeName,
      ruleName,
    });

    if (result.outcome === 'unsupported') {
      await this.prisma.eventLog.create({
        data: {
          eventId,
          organizationId,
          message: `Unsupported action "${actionTypeName}" for rule "${ruleName}": ${result.details}`,
        },
      });
      return;
    }

    await this.prisma.eventLog.create({
      data: {
        eventId,
        organizationId,
        message: `Executed action "${actionTypeName}" for rule "${ruleName}": ${result.details}`,
      },
    });
  }

  private async emitRealtimeStatus(eventId: string, status: EventStatus) {
    void eventId;
    void status;
  }
}
