import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { JwtUser } from 'src/auth/types/jwt-user';
import { Role } from 'generated/prisma/enums';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { UpdateNotificationDto } from './dto/update-notification.dto';
import { NotificationService } from './notification.service';
import { ApiResponse } from 'src/lib/helpers/api-response';

@ApiTags('notification')
@ApiBearerAuth('access-token')
@Controller('notification')
@UseGuards(JwtAuthGuard)
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.ORG_ADMIN)
  @ApiOperation({ summary: 'Create a notification for a user (org admin)' })
  async create(
    @CurrentUser() user: JwtUser,
    @Body() createNotificationDto: CreateNotificationDto,
  ) {
    try {
      const result = await this.notificationService.create(createNotificationDto, user);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  @Get()
  @ApiOperation({
    summary:
      'List notifications (org admins see all in org; users see their own)',
  })
  async findAll(@CurrentUser() user: JwtUser) {
    try {
      const result = await this.notificationService.findAll(user);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  @Get(':id')
  async findOne(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    try {
      const result = await this.notificationService.findOne(id, user);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateNotificationDto: UpdateNotificationDto,
  ) {
    try {
      const result = await this.notificationService.update(id, updateNotificationDto, user);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.ORG_ADMIN)
  async remove(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    try {
      const result = await this.notificationService.remove(id, user);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }
}
