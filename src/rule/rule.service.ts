import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from 'generated/prisma/enums';
import { PrismaService } from 'src/prisma/prisma.service';
import { JwtUser } from 'src/auth/types/jwt-user';
import { CreateRuleDto } from './dto/create-rule.dto';
import { UpdateRuleDto } from './dto/update-rule.dto';
import { Prisma } from 'generated/prisma/client';

type SearchParams = {
  isActive?: boolean;
};

const ruleInclude = {
  eventType: true,
  ruleActions: {
    orderBy: { sortOrder: 'asc' as const },
    include: { actionType: true },
  },
};

@Injectable()
export class RuleService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertOrgAdmin(jwt: JwtUser) {
    if (jwt.role !== Role.ORG_ADMIN) {
      throw new ForbiddenException();
    }
  }

  private async assertUniqueActionTypeIds(ids: string[]) {
    const unique = new Set(ids);
    if (unique.size !== ids.length) {
      throw new ConflictException('Duplicate action type ids');
    }
  }

  /** At most one active rule per organization + event type (enforced by DB; checked here for clearer errors). */
  private async assertSingleActiveSlot(
    organizationId: string,
    eventTypeId: string,
    excludeRuleId: string | undefined,
    db: Pick<PrismaService, 'rule'>,
  ) {
    const existing = await db.rule.findFirst({
      where: {
        organizationId,
        eventTypeId,
        isActive: true,
        ...(excludeRuleId !== undefined && { id: { not: excludeRuleId } }),
      },
    });
    if (existing) {
      throw new ConflictException(
        'An active rule already exists for this event type.',
      );
    }
  }

  private async validateActionTypesExist(actionTypeIds: string[]) {
    const found = await this.prisma.actionType.findMany({
      where: { id: { in: actionTypeIds } },
      select: { id: true },
    });
    if (found.length !== actionTypeIds.length) {
      throw new NotFoundException('One or more action types were not found');
    }
  }

  async create(jwt: JwtUser, dto: CreateRuleDto) {
    await this.assertOrgAdmin(jwt);
    await this.assertUniqueActionTypeIds(dto.actionTypeIds);
    await this.prisma.eventType.findFirstOrThrow({
      where: { id: dto.eventTypeId },
    });
    await this.validateActionTypesExist(dto.actionTypeIds);

    const isActive = dto.isActive ?? true;
    if (isActive) {
      await this.assertSingleActiveSlot(
        jwt.organizationId,
        dto.eventTypeId,
        undefined,
        this.prisma,
      );
    }

    return this.prisma.rule.create({
      data: {
        name: dto.name.trim(),
        eventTypeId: dto.eventTypeId,
        isActive,
        createdById: jwt.userId,
        organizationId: jwt.organizationId,
        ruleActions: {
          create: dto.actionTypeIds.map((actionTypeId, sortOrder) => ({
            actionTypeId,
            sortOrder,
          })),
        },
      },
      include: ruleInclude,
    });
  }

  async findAll(jwt: JwtUser, page: number, limit: number, searchParams: SearchParams) {
    const skip = (page - 1) * limit;
    const where: Prisma.RuleWhereInput = {
      organizationId: jwt.organizationId,
      ...(searchParams.isActive !== undefined && { isActive: searchParams.isActive }),
    };
    const [count, rules] = await Promise.all([
      this.prisma.rule.count({ where }),
      this.prisma.rule.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
        include: ruleInclude,
      }),
    ]);
    return {
      data: rules,
      total: count,
      page,
      limit,
    };
  }

  async findOne(id: string, jwt: JwtUser) {
    const rule = await this.prisma.rule.findFirst({
      where: { id, organizationId: jwt.organizationId },
      include: ruleInclude,
    });
    if (!rule) {
      throw new NotFoundException('Rule not found');
    }
    return rule;
  }

  async update(id: string, dto: UpdateRuleDto, jwt: JwtUser) {
    await this.assertOrgAdmin(jwt);

    if (
      dto.name === undefined &&
      dto.eventTypeId === undefined &&
      dto.actionTypeIds === undefined &&
      dto.isActive === undefined
    ) {
      return this.findOne(id, jwt);
    }

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.rule.findFirst({
        where: { id, organizationId: jwt.organizationId },
      });
      if (!existing) {
        throw new NotFoundException('Rule not found');
      }

      const nextEventTypeId = dto.eventTypeId ?? existing.eventTypeId;
      const nextIsActive = dto.isActive ?? existing.isActive;

      if (dto.eventTypeId) {
        await tx.eventType.findFirstOrThrow({ where: { id: dto.eventTypeId } });
      }

      if (dto.actionTypeIds !== undefined) {
        await this.assertUniqueActionTypeIds(dto.actionTypeIds);
        await this.validateActionTypesExist(dto.actionTypeIds);
      }

      if (nextIsActive) {
        await this.assertSingleActiveSlot(
          jwt.organizationId,
          nextEventTypeId,
          id,
          tx,
        );
      }

      if (dto.actionTypeIds !== undefined) {
        await tx.ruleAction.deleteMany({ where: { ruleId: id } });
      }

      await tx.rule.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name.trim() }),
          ...(dto.eventTypeId !== undefined && { eventTypeId: dto.eventTypeId }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
          ...(dto.actionTypeIds !== undefined && {
            ruleActions: {
              create: dto.actionTypeIds.map((actionTypeId, sortOrder) => ({
                actionTypeId,
                sortOrder,
              })),
            },
          }),
        },
      });
    });

    return this.findOne(id, jwt);
  }

  async remove(id: string, jwt: JwtUser) {
    await this.assertOrgAdmin(jwt);
    await this.findOne(id, jwt);
    await this.prisma.rule.delete({ where: { id } });
    return { id };
  }
}
