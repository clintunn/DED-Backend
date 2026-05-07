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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { JwtUser } from 'src/auth/types/jwt-user';
import { Role } from 'generated/prisma/enums';
import { CreateUserDto } from './dto/create-user.dto';
import { FindUsersQueryDto } from './dto/find-users-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserService } from './user.service';
import { ApiResponse } from 'src/lib/helpers/api-response';

@ApiTags('users')
@ApiBearerAuth('access-token')
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  // @Post()
  // @UseGuards(RolesGuard)
  // @Roles(Role.ORG_ADMIN)
  // @ApiOperation({ summary: 'Create a user in your organization (org admin only)' })
  // create(
  //   @CurrentUser() actor: JwtUser,
  //   @Body() createUserDto: CreateUserDto,
  // ) {
  //   return this.userService.create(
  //     createUserDto,
  //     actor.organizationId,
  //     actor.userId,
  //   );
  // }

  @Get('team-members')
  @UseGuards(RolesGuard)
  @Roles(Role.ORG_ADMIN)
  @ApiOperation({ summary: 'List users in your organization' })
  async findAll(@CurrentUser() user: JwtUser, @Query() query: FindUsersQueryDto) {
    try {
      const page = query.page ?? 1;
      const limit = query.limit ?? 20;
      const result = await this.userService.findAll(page, limit, user, {
        email: query.email,
        role: query.role,
        createdAt: query.createdAt,
      });
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }


  @Patch(':id')
  @ApiOperation({ summary: 'Update a user (self or org admin)' })
  asyncupdate(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return this.userService.update(id, updateUserDto, user);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.ORG_ADMIN)
  @ApiOperation({ summary: 'Remove a user from the organization (org admin)' })
  remove(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.userService.remove(id, user);
  }
}
