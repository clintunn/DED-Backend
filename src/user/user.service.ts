import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma } from 'generated/prisma/client';
import { ActivityType, Role } from 'generated/prisma/enums';
import { PrismaService } from 'src/prisma/prisma.service';
import { JwtUser } from 'src/auth/types/jwt-user';
import { BCRYPT_ROUNDS } from 'src/common/bcrypt-constants';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { publicUserSelect } from './user.select';

type SearchParams = {
  email?: string;
  role?: Role;
  createdAt?: Date | string;
};

@Injectable()
export class UserService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    dto: CreateUserDto,
    organizationId: string,
    actorUserId: string,
  ) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Email already registered');
    }
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const user = await this.prisma.user.create({
      data: {
        email,
        password: passwordHash,
        role: dto.role,
        organizationId,
      },
      select: publicUserSelect,
    });

    await this.prisma.activityLog.create({
      data: {
        type: ActivityType.CREATE_USER,
        userId: actorUserId,
        organizationId,
      },
    });

    return user;
  }

  async findAll(
    page: number,
    limit: number,
    jwt: JwtUser,
    searchParams: SearchParams,
  ) {
    const skip = (page - 1) * limit;

    const whereClause: Prisma.UserWhereInput = {
      organizationId: jwt.organizationId,
      ...(searchParams.email && {
        email: {
          contains: searchParams.email,
          mode: Prisma.QueryMode.insensitive,
        },
      }),
      ...(searchParams.role && { role: searchParams.role }),
      ...(searchParams.createdAt && {
        createdAt: { gte: new Date(searchParams.createdAt) },
      }),
    };

    const [count, users] = await Promise.all([
      this.prisma.user.count({ where: whereClause }),
      this.prisma.user.findMany({
        where: whereClause,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: publicUserSelect,
      }),
    ]);

    return {
      data: users,
      total: count,
      page,
      limit,
    };
  }

  async findOne(id: string, jwt: JwtUser) {
    const user = await this.prisma.user.findFirst({
      where: { id, organizationId: jwt.organizationId },
      select: publicUserSelect,
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (jwt.role !== Role.ORG_ADMIN && jwt.userId !== id) {
      throw new ForbiddenException();
    }
    return user;
  }

  async update(id: string, dto: UpdateUserDto, jwt: JwtUser) {
    const existing = await this.prisma.user.findFirst({
      where: { id, organizationId: jwt.organizationId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    const isAdmin = jwt.role === Role.ORG_ADMIN;
    const isSelf = jwt.userId === id;

    if (!isSelf && !isAdmin) {
      throw new ForbiddenException();
    }

    if (!isAdmin && dto.role !== undefined) {
      throw new ForbiddenException(
        'Only an organization admin may change roles',
      );
    }

    if (dto.email) {
      const email = dto.email.trim().toLowerCase();
      const taken = await this.prisma.user.findFirst({
        where: { email, NOT: { id } },
        select: { id: true },
      });
      if (taken) {
        throw new ConflictException('Email already in use');
      }
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.email !== undefined) {
      data.email = dto.email.trim().toLowerCase();
    }
    if (dto.role !== undefined) {
      data.role = dto.role;
    }
    if (dto.password !== undefined) {
      data.password = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    }

    if (Object.keys(data).length === 0) {
      return this.prisma.user.findFirstOrThrow({
        where: { id, organizationId: jwt.organizationId },
        select: publicUserSelect,
      });
    }

    const user = await this.prisma.user.update({
      where: { id },
      data,
      select: publicUserSelect,
    });

    await this.prisma.activityLog.create({
      data: {
        type: ActivityType.UPDATE_USER,
        userId: jwt.userId,
        organizationId: jwt.organizationId,
      },
    });

    return user;
  }

  async remove(id: string, jwt: JwtUser) {
    if (jwt.role !== Role.ORG_ADMIN) {
      throw new ForbiddenException();
    }
    if (jwt.userId === id) {
      throw new ForbiddenException('You cannot remove your own account');
    }

    const existing = await this.prisma.user.findFirst({
      where: { id, organizationId: jwt.organizationId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    await this.prisma.user.delete({ where: { id } });

    await this.prisma.activityLog.create({
      data: {
        type: ActivityType.DELETE_USER_FROM_ORG,
        userId: jwt.userId,
        organizationId: jwt.organizationId,
      },
    });

    return { id };
  }
}
