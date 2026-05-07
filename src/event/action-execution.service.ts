import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { NotificationStatus, Priority, Role } from 'generated/prisma/enums';
import { MailService } from 'src/mail/mail.service';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  DownstreamJobData,
  ENQUEUE_DOWNSTREAM_JOB,
  EVENTS_QUEUE,
  RETRY_WEBHOOK_JOB,
} from './event.queue';

type ActionExecutionInput = {
  eventId: string;
  organizationId: string;
  eventTypeId: string;
  userId: string;
  actionTypeName: string;
  ruleName: string;
};

type ActionExecutionResult = {
  outcome: 'executed' | 'unsupported';
  details: string;
};

@Injectable()
export class ActionExecutionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    @InjectQueue(EVENTS_QUEUE)
    private readonly eventsQueue: Queue<DownstreamJobData>,
  ) {}

  async execute(input: ActionExecutionInput): Promise<ActionExecutionResult> {
    const handler = this.actionHandlers[input.actionTypeName];
    if (!handler) {
      return {
        outcome: 'unsupported',
        details: `No executor is registered for action type "${input.actionTypeName}"`,
      };
    }

    const details = await handler(input);
    return { outcome: 'executed', details };
  }

  private readonly actionHandlers: Record<
    string,
    (input: ActionExecutionInput) => Promise<string>
  > = {
    'log.event': this.handleLogEvent.bind(this),
    'enqueue.job': this.handleEnqueueJob.bind(this),
    'notify.user': this.handleNotifyUser.bind(this),
    'notify.admin': this.handleNotifyAdmin.bind(this),
    'retry.webhook': this.handleRetryWebhook.bind(this),
  };

  private async handleLogEvent(input: ActionExecutionInput): Promise<string> {
    await this.prisma.eventLog.create({
      data: {
        eventId: input.eventId,
        organizationId: input.organizationId,
        message: `Audit action for event type "${input.eventTypeId}" under rule "${input.ruleName}"`,
      },
    });
    return 'Audit event log appended';
  }

  private async handleEnqueueJob(input: ActionExecutionInput): Promise<string> {
    await this.eventsQueue.add(
      ENQUEUE_DOWNSTREAM_JOB,
      {
        eventId: input.eventId,
        organizationId: input.organizationId,
        actionTypeName: input.actionTypeName,
        ruleName: input.ruleName,
      },
      { removeOnComplete: true },
    );
    return `Queued downstream job "${ENQUEUE_DOWNSTREAM_JOB}"`;
  }

  private async handleRetryWebhook(input: ActionExecutionInput): Promise<string> {
    await this.eventsQueue.add(
      RETRY_WEBHOOK_JOB,
      {
        eventId: input.eventId,
        organizationId: input.organizationId,
        actionTypeName: input.actionTypeName,
        ruleName: input.ruleName,
      },
      {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: true,
      },
    );
    return `Queued webhook retry job "${RETRY_WEBHOOK_JOB}"`;
  }

  private async handleNotifyUser(input: ActionExecutionInput): Promise<string> {
    const message = `Action "${input.actionTypeName}" triggered by rule "${input.ruleName}"`;
    const recipient = await this.prisma.user.findFirst({
      where: { id: input.userId, organizationId: input.organizationId },
      select: { email: true },
    });
    if (!recipient) {
      return `No user found to notify for id ${input.userId}`;
    }

    const notification = await this.prisma.notification.create({
      data: {
        organizationId: input.organizationId,
        userId: input.userId,
        message,
        priority: Priority.MEDIUM,
        status: NotificationStatus.PENDING,
      },
    });

    const emailNote = await this.tryEmailAndUpdateNotification(
      notification.id,
      recipient.email,
      `Derin: ${input.ruleName}`,
      message,
    );
    return `Notification created for user ${input.userId}; ${emailNote}`;
  }

  private async handleNotifyAdmin(input: ActionExecutionInput): Promise<string> {
    const message = `Action "${input.actionTypeName}" triggered by rule "${input.ruleName}"`;
    const admins = await this.prisma.user.findMany({
      where: {
        organizationId: input.organizationId,
        role: Role.ORG_ADMIN,
      },
      select: { id: true, email: true },
    });

    if (admins.length === 0) {
      return 'No organization admin found to notify';
    }

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    for (const admin of admins) {
      const notification = await this.prisma.notification.create({
        data: {
          organizationId: input.organizationId,
          userId: admin.id,
          message,
          priority: Priority.HIGH,
          status: NotificationStatus.PENDING,
        },
      });
      const outcome = await this.tryEmailAndUpdateNotification(
        notification.id,
        admin.email,
        `Derin admin alert: ${input.ruleName}`,
        message,
      );
      if (outcome === 'sent') sent += 1;
      else if (outcome === 'skipped') skipped += 1;
      else failed += 1;
    }

    return `Notifications created for ${admins.length} org admin(s); email: ${sent} sent, ${skipped} in-app only (mail off), ${failed} failed`;
  }

  /**
   * Attempts outbound email; updates notification to SENT/FAILED or leaves PENDING when mail is disabled.
   * @returns outcome summary for metrics string
   */
  private async tryEmailAndUpdateNotification(
    notificationId: string,
    toEmail: string,
    subject: string,
    text: string,
  ): Promise<'sent' | 'skipped' | 'failed'> {
    try {
      const result = await this.mail.sendNotificationEmail({
        to: toEmail,
        subject,
        text,
      });
      if (result === 'skipped') {
        return 'skipped';
      }
      await this.prisma.notification.update({
        where: { id: notificationId },
        data: { status: NotificationStatus.SENT },
      });
      return 'sent';
    } catch {
      await this.prisma.notification.update({
        where: { id: notificationId },
        data: { status: NotificationStatus.FAILED },
      });
      return 'failed';
    }
  }
}
