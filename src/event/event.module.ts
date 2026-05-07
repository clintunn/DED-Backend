import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { MailModule } from 'src/mail/mail.module';
import { EventService } from './event.service';
import { EventController } from './event.controller';
import { EventProcessor } from './event.processor';
import { ActionExecutionService } from './action-execution.service';
import { EVENTS_QUEUE } from './event.queue';

@Module({
  imports: [
    MailModule,
    BullModule.registerQueue({
      name: EVENTS_QUEUE,
    }),
  ],
  controllers: [EventController],
  providers: [EventService, EventProcessor, ActionExecutionService],
})
export class EventModule {}
