import { Injectable } from '@nestjs/common';
import { ActivityType, Prisma } from 'generated/prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { minimalUserSelect } from 'src/user/user.select';
import { CreateActivityDto } from './dto/create-activity.dto';

type SearchParams = {
  organizationId: string;
  type?: ActivityType;
  createdAt?: Date | string | { gte: Date | string; lte: Date | string };
};
@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createActivityDto: CreateActivityDto) {
    const { type, userId, organizationId } = createActivityDto;
    const activity = await this.prisma.activityLog.create({
      data: { type, userId, organizationId },
    });

    return activity;
  }

  async findAllOrg(page: number, limit: number, searchParams: SearchParams) {
    const { organizationId, type, createdAt } = searchParams;
    const skip = (page - 1) * limit;
    const where: Prisma.ActivityLogWhereInput = {
      organizationId,
      ...(type && { type }),
      ...(createdAt && { createdAt }),
    };

    const [count, activities] = await Promise.all([
      this.prisma.activityLog.count({ where }),
      this.prisma.activityLog.findMany({
        where,
        include: { user: { select: minimalUserSelect } },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      data: activities,
      total: count,
      page,
      limit,
    };
  }
}
