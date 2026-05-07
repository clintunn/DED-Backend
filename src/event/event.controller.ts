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
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtUser } from 'src/auth/types/jwt-user';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { EventService } from './event.service';
import { EventStatus } from 'generated/prisma/enums';
import { ApiResponse } from 'src/lib/helpers/api-response';

@ApiTags('event')
@ApiBearerAuth('access-token')
@Controller('events')
@UseGuards(JwtAuthGuard)
export class EventController {
  constructor(private readonly eventService: EventService) {}

  @Post()
  @ApiOperation({
    summary:
      'Create an event (saved as PENDING and processed asynchronously by worker)',
  })
  async create(
    @CurrentUser() user: JwtUser,
    @Body() createEventDto: CreateEventDto,
  ) {
    try {
      const result = await this.eventService.create(createEventDto, user);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  @Get()
  @ApiOperation({
    summary: 'List events (org admins see all; users see their own)',
  })
  async findAll(@CurrentUser() user: JwtUser, @Query('page') page, @Query('limit') limit, @Query('eventTypeId') eventTypeId, @Query('userId') userId, @Query('status') status, @Query('createdAt') createdAt) {
    try {
      const pageNumber = parseInt(page, 10) || 1;
      const limitNumber = parseInt(limit, 10) || 10;
      const searchParams = {
        eventTypeId,
        userId,
        status: status as EventStatus,
        createdAt: createdAt as Date | string | { gte: Date | string; lte: Date | string },
      };
      const result = await this.eventService.findAll( pageNumber, limitNumber, searchParams, user);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  @Get('my')
  async findAllMy(@CurrentUser() user: JwtUser,
    @Query('page') page,
    @Query('limit') limit,
    @Query('eventTypeId') eventTypeId,
    @Query('status') status,
    @Query('createdAt') createdAt,
  ) {
    try {
      const pageNumber = parseInt(page, 10) || 1;
      const limitNumber = parseInt(limit, 10) || 10;
      const searchParams = {
        eventTypeId,
        status: status as EventStatus,
        createdAt: createdAt as Date | string | { gte: Date | string; lte: Date | string },
      };
      const result = await this.eventService.findAllMy(pageNumber, limitNumber, user, searchParams);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  @Get('event-types')
  async getEventTypes(@CurrentUser() user: JwtUser) {
    try {
      const result = await this.eventService.findAllEventTypes();
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  @Get(':id/logs')
  @ApiOperation({ summary: 'List processing logs for an event (chronological)' })
  async findLogs(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    try {
      const result = await this.eventService.findLogs(id, user);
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
      const result = await this.eventService.findOne(id, user);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateEventDto: UpdateEventDto,
  ) {
    try {
      const result = await this.eventService.update(id, updateEventDto, user);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    try {
      const result = await this.eventService.remove(id, user);
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }
}
