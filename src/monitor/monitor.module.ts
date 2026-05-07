import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { TerminusModule } from '@nestjs/terminus';
import { EVENTS_QUEUE } from 'src/event/event.queue';
import { MonitorService } from './monitor.service';
import { MonitorController } from './monitor.controller';
import { PrismaHealthIndicator } from './indicators/prisma.indicator';
import { QueueHealthIndicator } from './indicators/queue.indicator';
import { RedisHealthIndicator } from './indicators/redis.indicator';

@Module({
  imports: [
    TerminusModule,
    BullModule.registerQueue({
      name: EVENTS_QUEUE,
    }),
  ],
  controllers: [MonitorController],
  providers: [
    MonitorService,
    PrismaHealthIndicator,
    RedisHealthIndicator,
    QueueHealthIndicator,
  ],
})
export class MonitorModule {}
