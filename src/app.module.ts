import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { RuleModule } from './rule/rule.module';
import { EventModule } from './event/event.module';
import { NotificationModule } from './notification/notification.module';
import { MonitorModule } from './monitor/monitor.module';
import { UserModule } from './user/user.module';
import { ActionModule } from './action/action.module';
import { ActivityService } from './activity/activity.service';
import { ActivityModule } from './activity/activity.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST ?? '127.0.0.1',
        port: Number(process.env.REDIS_PORT ?? 6379),
      },
    }),
    PrismaModule,
    AuthModule,
    RuleModule,
    EventModule,
    NotificationModule,
    MonitorModule,
    UserModule,
    ActionModule,
    ActivityModule,
  ],
  controllers: [AppController],
  providers: [AppService, ActivityService],
})
export class AppModule {}
