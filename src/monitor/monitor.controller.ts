import { Controller, Get, HttpStatus, UseGuards } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  MemoryHealthIndicator,
} from '@nestjs/terminus';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from 'generated/prisma/enums';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { JwtUser } from 'src/auth/types/jwt-user';
import { MonitorService } from './monitor.service';
import { ApiResponse } from 'src/lib/helpers/api-response';
import { PrismaHealthIndicator } from './indicators/prisma.indicator';
import { QueueHealthIndicator } from './indicators/queue.indicator';
import { RedisHealthIndicator } from './indicators/redis.indicator';

function formatError(error: unknown): { message: string; details?: string } {
  if (error instanceof Error) {
    return { message: error.message, details: error.stack };
  }
  return { message: 'Unexpected error' };
}

@ApiTags('monitor')
@Controller('monitor')
export class MonitorController {
  constructor(
    private readonly monitorService: MonitorService,
    private readonly healthCheckService: HealthCheckService,
    private readonly prismaIndicator: PrismaHealthIndicator,
    private readonly redisIndicator: RedisHealthIndicator,
    private readonly queueIndicator: QueueHealthIndicator,
    private readonly memoryIndicator: MemoryHealthIndicator,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe (dependency-free)' })
  async live() {
    try {
      const result = await this.monitorService.getLive();
      return ApiResponse.success(result);
    } catch (error) {
      const normalized = formatError(error);
      return ApiResponse.error(
        normalized.message,
        HttpStatus.BAD_REQUEST,
        normalized.details,
      );
    }
  }

  @Get('ready')
  @HealthCheck()
  @ApiOperation({ summary: 'Readiness probe (database, redis, queue, memory)' })
  ready() {
    return this.healthCheckService.check([
      () => this.prismaIndicator.isHealthy('database'),
      () => this.redisIndicator.isHealthy('redis'),
      () => this.queueIndicator.isHealthy('events_queue'),
      () => this.memoryIndicator.checkHeap('memory_heap', 250 * 1024 * 1024),
    ]);
  }

  @Get('version')
  @ApiOperation({ summary: 'Service version and runtime metadata' })
  version() {
    return ApiResponse.success(this.monitorService.getVersion());
  }

  @Get('health')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ORG_ADMIN)
  @ApiBearerAuth('access-token')
  @HealthCheck()
  @ApiOperation({ summary: 'Admin health detail (readiness superset)' })
  health() {
    return this.healthCheckService.check([
      () => this.prismaIndicator.isHealthy('database'),
      () => this.redisIndicator.isHealthy('redis'),
      () => this.queueIndicator.isHealthy('events_queue'),
      () => this.memoryIndicator.checkHeap('memory_heap', 250 * 1024 * 1024),
    ]);
  }

  @Get('status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Operational status and queue metrics' })
  async status(@CurrentUser() user: JwtUser) {
    try {
      const result = await this.monitorService.getStatus(user.organizationId);
      return ApiResponse.success(result);
    } catch (error) {
      const normalized = formatError(error);
      return ApiResponse.error(
        normalized.message,
        HttpStatus.BAD_REQUEST,
        normalized.details,
      );
    }
  }
}
