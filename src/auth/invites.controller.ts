import {
  Body,
  Controller,
  HttpException,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { Roles } from './decorators/roles.decorator';
import { AcceptInviteDto } from './dto/accept-invite.dto';
import { CreateInviteDto } from './dto/create-invite.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { JwtUser } from './types/jwt-user';
import { ApiResponse } from 'src/lib/helpers/api-response';

function formatCatchError(error: unknown): {
  message: string;
  stack?: string;
  statusCode: number;
} {
  if (error instanceof HttpException) {
    return {
      message: error.message,
      stack: error.stack,
      statusCode: error.getStatus(),
    };
  }
  if (error instanceof Error) {
    return {
      message: error.message,
      stack: error.stack,
      statusCode: HttpStatus.BAD_REQUEST,
    };
  }
  return { message: 'Unexpected error', statusCode: HttpStatus.BAD_REQUEST };
}

@ApiTags('invites')
@Controller('invites')
export class InvitesController {
  constructor(private readonly auth: AuthService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ORG_ADMIN)
  @ApiBearerAuth('access-token')
  async create(@CurrentUser() user: JwtUser, @Body() dto: CreateInviteDto) {
    try {
      const result = await this.auth.createInvite(user, dto);
      return ApiResponse.success(result);
    } catch (error) {
      const e = formatCatchError(error);
      return ApiResponse.error(e.message, e.statusCode, e.stack);
    }
  }

  @Post('accept')
  async accept(@Body() dto: AcceptInviteDto) {
    try {
      const result = await this.auth.acceptInvite(dto);
      return ApiResponse.success(result);
    } catch (error) {
      const e = formatCatchError(error);
      return ApiResponse.error(e.message, e.statusCode, e.stack);
    }
  }
}
