import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import {
  HealthIndicatorResult,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { Queue } from 'bullmq';
import { EVENTS_QUEUE } from 'src/event/event.queue';

@Injectable()
export class RedisHealthIndicator {
  constructor(
    @InjectQueue(EVENTS_QUEUE) private readonly eventsQueue: Queue,
    private readonly healthIndicatorService: HealthIndicatorService,
  ) {}

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const indicator = this.healthIndicatorService.check(key);

    try {
      const client = await this.eventsQueue.client;
      const pong = await client.ping();
      if (pong !== 'PONG') {
        return indicator.down({
          redis: 'unhealthy',
          message: `Ping returned ${String(pong)}`,
        });
      }
      return indicator.up({ redis: 'reachable' });
    } catch (error) {
      return indicator.down({
        redis: 'unreachable',
        message: error instanceof Error ? error.message : 'Unknown redis error',
      });
    }
  }
}
