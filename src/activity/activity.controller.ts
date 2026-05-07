import { Controller, Get, HttpStatus, Query, UseGuards } from '@nestjs/common';
import { ActivityService } from './activity.service';
import { ApiResponse } from 'src/lib/helpers/api-response';
import { ActivityType } from 'generated/prisma/client';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { JwtUser } from 'src/auth/types/jwt-user';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';

@ApiTags('activity')
@ApiBearerAuth('access-token')
@Controller('activity')
@UseGuards(JwtAuthGuard)
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @Get()
  async findAllOrg(
    @CurrentUser() user: JwtUser,
    @Query('page') page: string,
    @Query('limit') limit: string,
    @Query('type') type: ActivityType,
    @Query('createdAt') createdAt: string,
  ) {
    try {
      const pageNumber = parseInt(page, 10) || 1;
      const limitNumber = parseInt(limit, 10) || 10;
      const searchParams = {
        organizationId: user.organizationId,
        type,
        createdAt: createdAt as
          | Date
          | string
          | { gte: Date | string; lte: Date | string },
      };
      const result = await this.activityService.findAllOrg(
        pageNumber,
        limitNumber,
        searchParams,
      );
      return ApiResponse.success(result);
    } catch (error) {
      if (error instanceof Error) {
        return ApiResponse.error(
          error.message,
          HttpStatus.BAD_REQUEST,
          error.stack,
        );
      }
      return ApiResponse.error('Unexpected error', HttpStatus.BAD_REQUEST);
    }
  }
}
