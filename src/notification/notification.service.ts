import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from 'generated/prisma/enums';
import { PrismaService } from 'src/prisma/prisma.service';
import { JwtUser } from 'src/auth/types/jwt-user';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { UpdateNotificationDto } from './dto/update-notification.dto';

@Injectable()
export class NotificationService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertTargetUserInOrg(userId: string, organizationId: string) {
    const u = await this.prisma.user.findFirst({
      where: { id: userId, organizationId },
      select: { id: true },
    });
    if (!u) {
      throw new NotFoundException('User not found in this organization');
    }
  }

  async create(dto: CreateNotificationDto, jwt: JwtUser) {
    if (jwt.role !== Role.ORG_ADMIN) {
      throw new ForbiddenException();
    }
    await this.assertTargetUserInOrg(dto.userId, jwt.organizationId);

    return this.prisma.notification.create({
      data: {
        message: dto.message.trim(),
        userId: dto.userId,
        organizationId: jwt.organizationId,
        priority: dto.priority,
        status: dto.status,
      },
      include: { user: { select: { id: true, email: true } } },
    });
  }

  async findAll(jwt: JwtUser) {
    const where =
      jwt.role === Role.ORG_ADMIN
        ? { organizationId: jwt.organizationId }
        : {
            organizationId: jwt.organizationId,
            userId: jwt.userId,
          };

    return this.prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { id: true, email: true } } },
    });
  }

  async findOne(id: string, jwt: JwtUser) {
    const notification = await this.prisma.notification.findFirst({
      where: { id, organizationId: jwt.organizationId },
      include: { user: { select: { id: true, email: true } } },
    });
    if (!notification) {
      throw new NotFoundException('Notification not found');
    }
    if (jwt.role !== Role.ORG_ADMIN && notification.userId !== jwt.userId) {
      throw new ForbiddenException();
    }
    return notification;
  }

  async update(id: string, dto: UpdateNotificationDto, jwt: JwtUser) {
    await this.findOne(id, jwt);

    return this.prisma.notification.update({
      where: { id },
      data: {
        ...(dto.message !== undefined && { message: dto.message.trim() }),
        ...(dto.priority !== undefined && { priority: dto.priority }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
      include: { user: { select: { id: true, email: true } } },
    });
  }

  async remove(id: string, jwt: JwtUser) {
    if (jwt.role !== Role.ORG_ADMIN) {
      throw new ForbiddenException();
    }
    await this.findOne(id, jwt);
    await this.prisma.notification.delete({ where: { id } });
    return { id };
  }
}
