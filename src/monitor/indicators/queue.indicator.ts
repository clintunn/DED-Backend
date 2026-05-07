import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import {
  HealthIndicatorResult,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { Queue } from 'bullmq';
import { EVENTS_QUEUE } from 'src/event/event.queue';

@Injectable()
export class QueueHealthIndicator {
  constructor(
    @InjectQueue(EVENTS_QUEUE) private readonly eventsQueue: Queue,
    private readonly healthIndicatorService: HealthIndicatorService,
  ) {}

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const indicator = this.healthIndicatorService.check(key);

    try {
      const counts = await this.eventsQueue.getJobCounts(
        'waiting',
        'active',
        'delayed',
        'failed',
        'paused',
      );
      if ((counts.paused ?? 0) > 0) {
        return indicator.down({
          queue: 'paused',
          paused: counts.paused ?? 0,
        });
      }
      return indicator.up({
        queue: 'ready',
        waiting: counts.waiting ?? 0,
        active: counts.active ?? 0,
        delayed: counts.delayed ?? 0,
        failed: counts.failed ?? 0,
      });
    } catch (error) {
      return indicator.down({
        queue: 'unreachable',
        message: error instanceof Error ? error.message : 'Unknown queue error',
      });
    }
  }
}
