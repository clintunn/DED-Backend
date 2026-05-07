import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { JwtUser } from 'src/auth/types/jwt-user';
import { Role } from 'generated/prisma/enums';
import { CreateRuleDto } from './dto/create-rule.dto';
import { UpdateRuleDto } from './dto/update-rule.dto';
import { RuleService } from './rule.service';
import { ApiResponse } from 'src/lib/helpers/api-response';

@ApiTags('rule')
@ApiBearerAuth('access-token')
@Controller('rule')
@UseGuards(JwtAuthGuard)
export class RuleController {
  constructor(private readonly ruleService: RuleService) {}

  private handleError(error: unknown) {
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : HttpStatus.BAD_REQUEST;
    const message =
      error instanceof Error ? error.message : 'An error occurred';
    const stack = error instanceof Error ? error.stack : undefined;
    return ApiResponse.error(message, status, stack);
  }

  private rethrowHttpOrHandle(error: unknown) {
    if (error instanceof HttpException) throw error;
    return this.handleError(error);
  }

  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.ORG_ADMIN)
  @ApiOperation({ summary: 'Create a rule (org admin)' })
  async create(@Body() createRuleDto: CreateRuleDto, @CurrentUser() user: JwtUser) {
    try {
      const result = await this.ruleService.create(user, createRuleDto);
      return ApiResponse.success(result);
    } catch (error) {
      return this.rethrowHttpOrHandle(error);
    }
  }

  @Get()
  async findAll(
    @CurrentUser() user: JwtUser,
    @Query('page') page: string,
    @Query('limit') limit: string,
    @Query('isActive') isActive?: string,
  ) {
    try {
      const pageNumber = parseInt(page, 10) || 1;
      const limitNumber = parseInt(limit, 10) || 10;
      const searchParams = {
        ...(isActive !== undefined && { isActive: isActive === 'true' }),
      };
      const result = await this.ruleService.findAll(user, pageNumber, limitNumber, searchParams);
      return ApiResponse.success(result);
    } catch (error) {
      return this.rethrowHttpOrHandle(error);
    }
  }

  @Get(':id')
  async findOne(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    try {
      const result = await this.ruleService.findOne(id, user);
      return ApiResponse.success(result);
    } catch (error) {
      return this.rethrowHttpOrHandle(error);
    }
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.ORG_ADMIN)
  async update(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateRuleDto: UpdateRuleDto,
  ) {
    try {
      const result = await this.ruleService.update(id, updateRuleDto, user);
      return ApiResponse.success(result);
    } catch (error) {
      return this.rethrowHttpOrHandle(error);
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
      const result = await this.ruleService.remove(id, user);
      return ApiResponse.success(result);
    } catch (error) {
      return this.rethrowHttpOrHandle(error);
    }
  }
}
