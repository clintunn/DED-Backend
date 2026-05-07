import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { EventStatus, NotificationStatus } from 'generated/prisma/enums';
import { EVENTS_QUEUE } from 'src/event/event.queue';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class MonitorService {
  private readonly startedAt = new Date();

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(EVENTS_QUEUE) private readonly eventsQueue: Queue,
  ) {}

  async getLive(): Promise<{ status: string }> {
    return Promise.resolve({ status: 'live' });
  }

  getVersion() {
    return {
      version: process.env.npm_package_version ?? '0.0.0',
      commit: process.env.GIT_SHA ?? 'unknown',
      env: process.env.NODE_ENV ?? 'development',
      nodeVersion: process.version,
      startedAt: this.startedAt.toISOString(),
      uptimeSec: Math.floor(process.uptime()),
    };
  }

  async getStatus(organizationId: string) {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const tenMinutesAgo = new Date(now.getTime() - 10 * 60 * 1000);

    const [
      queueCounts,
      stuckEvents,
      failedEventsLastHour,
      failedNotificationsLastHour,
      lastEventLog,
    ] = await Promise.all([
      this.eventsQueue.getJobCounts(
        'waiting',
        'active',
        'delayed',
        'failed',
        'completed',
      ),
      this.prisma.event.count({
        where: {
          organizationId,
          status: { in: [EventStatus.PENDING, EventStatus.PROCESSING] },
          updatedAt: { lt: tenMinutesAgo },
        },
      }),
      this.prisma.event.count({
        where: {
          organizationId,
          status: EventStatus.FAILED,
          updatedAt: { gt: oneHourAgo },
        },
      }),
      this.prisma.notification.count({
        where: {
          organizationId,
          status: NotificationStatus.FAILED,
          createdAt: { gt: oneHourAgo },
        },
      }),
      this.prisma.eventLog.findFirst({
        where: { organizationId },
        select: { createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      queue: {
        events: {
          waiting: queueCounts.waiting ?? 0,
          active: queueCounts.active ?? 0,
          delayed: queueCounts.delayed ?? 0,
          failed: queueCounts.failed ?? 0,
          completed: queueCounts.completed ?? 0,
        },
      },
      events: {
        stuck: stuckEvents,
        failedLastHour: failedEventsLastHour,
      },
      notifications: {
        failedLastHour: failedNotificationsLastHour,
      },
      worker: {
        lastEventLogAt: lastEventLog?.createdAt?.toISOString() ?? null,
      },
      at: now.toISOString(),
    };
  }
}
