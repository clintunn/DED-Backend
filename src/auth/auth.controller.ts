import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterFoundationDto } from './dto/register-foundation.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtUser } from './types/jwt-user';
import { ApiResponse } from 'src/lib/helpers/api-response';

function formatCatchError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return { message: error.message, stack: error.stack };
  }
  return { message: 'Unexpected error' };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register-foundation')
  async registerFoundation(@Body() dto: RegisterFoundationDto) {
    try {
      const result = await this.auth.registerFoundation(dto);
      return ApiResponse.success(result);
    } catch (error) {
      const e = formatCatchError(error);
      return ApiResponse.error(e.message, HttpStatus.BAD_REQUEST, e.stack);
    }
  }

  @Post('login')
  async login(@Body() dto: LoginDto) {
    try {
      const result = await this.auth.login(dto);
      return ApiResponse.success(result);
    } catch (error) {
      const e = formatCatchError(error);
      return ApiResponse.error(e.message, HttpStatus.BAD_REQUEST, e.stack);
    }
  }

  @Post('forgot-password')
  @ApiOperation({ summary: 'Request a password reset email (always succeeds)' })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    try {
      const result = await this.auth.forgotPassword(dto);
      return ApiResponse.success(result);
    } catch (error) {
      const e = formatCatchError(error);
      return ApiResponse.error(e.message, HttpStatus.BAD_REQUEST, e.stack);
    }
  }

  @Post('reset-password')
  @ApiOperation({
    summary: 'Set a new password using a reset token from email',
  })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    try {
      const result = await this.auth.resetPassword(dto);
      return ApiResponse.success(result);
    } catch (error) {
      const e = formatCatchError(error);
      return ApiResponse.error(e.message, HttpStatus.BAD_REQUEST, e.stack);
    }
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Change password while authenticated (requires current password)',
  })
  async changePassword(
    @CurrentUser() user: JwtUser,
    @Body() dto: ChangePasswordDto,
  ) {
    try {
      const result = await this.auth.changePassword(user, dto);
      return ApiResponse.success(result);
    } catch (error) {
      const e = formatCatchError(error);
      return ApiResponse.error(e.message, HttpStatus.BAD_REQUEST, e.stack);
    }
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  async me(@CurrentUser() user: JwtUser) {
    try {
      const result = await this.auth.getMe(user.userId);
      return ApiResponse.success(result);
    } catch (error) {
      const e = formatCatchError(error);
      return ApiResponse.error(e.message, HttpStatus.BAD_REQUEST, e.stack);
    }
  }
}
