import {
  ForbiddenException,
  InternalServerErrorException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Prisma } from 'generated/prisma/client';
import { EventStatus, Role } from 'generated/prisma/enums';
import { PrismaService } from 'src/prisma/prisma.service';
import { JwtUser } from 'src/auth/types/jwt-user';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import {
  EVENTS_QUEUE,
  PROCESS_EVENT_JOB,
  ProcessEventJobData,
} from './event.queue';

const eventDetailInclude = {
  eventType: true,
  user: { select: { id: true, email: true } },
  logs: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.EventInclude;

type SearchParams = {
  status?: EventStatus;
  createdAt?: Date | string | { gte: Date | string; lte: Date | string };
  eventTypeId?: string;
  userId?: string;
};

@Injectable()
export class EventService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(EVENTS_QUEUE)
    private readonly eventsQueue: Queue<ProcessEventJobData>,
  ) {}

  private async resolveSubjectUserId(
    dto: CreateEventDto,
    jwt: JwtUser,
  ): Promise<string> {
    if (dto.userId == null || dto.userId === jwt.userId) {
      return jwt.userId;
    }
    if (jwt.role !== Role.ORG_ADMIN) {
      throw new ForbiddenException(
        'Only an organization admin may create events for other users',
      );
    }
    const subject = await this.prisma.user.findFirst({
      where: { id: dto.userId, organizationId: jwt.organizationId },
      select: { id: true },
    });
    if (!subject) {
      throw new NotFoundException(
        'Subject user not found in this organization',
      );
    }
    return dto.userId;
  }

  async create(dto: CreateEventDto, jwt: JwtUser) {
    await this.prisma.eventType.findFirstOrThrow({
      where: { id: dto.eventTypeId },
    });

    const userId = await this.resolveSubjectUserId(dto, jwt);

    const event = await this.prisma.event.create({
      data: {
        payload: dto.payload as Prisma.InputJsonValue,
        status: EventStatus.PENDING,
        eventTypeId: dto.eventTypeId,
        userId,
        organizationId: jwt.organizationId,
      },
      include: { eventType: true, user: { select: { id: true, email: true } } },
    });

    try {
      await this.eventsQueue.add(
        PROCESS_EVENT_JOB,
        {
          eventId: event.id,
          organizationId: event.organizationId,
          eventTypeId: event.eventTypeId,
          userId: event.userId,
        },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: true,
        },
      );
    } catch {
      await this.prisma.event.delete({ where: { id: event.id } });
      throw new InternalServerErrorException(
        'Unable to queue event for processing',
      );
    }

    return event;
  }

  async findAllEventTypes() {
    return this.prisma.eventType.findMany({
      include: {
        recommendedActionType: true,
      },
    });
  }

  async findAll(
    page: number,
    limit: number,
    searchParams: SearchParams,
    jwt: JwtUser,
  ) {
    const skip = (page - 1) * limit;
    const isOrgAdmin = jwt.role === Role.ORG_ADMIN;
    const scopedUserId = isOrgAdmin ? searchParams.userId : jwt.userId;
    const where: Prisma.EventWhereInput = {
      organizationId: jwt.organizationId,
      ...(searchParams.eventTypeId && {
        eventTypeId: searchParams.eventTypeId,
      }),
      ...(scopedUserId && { userId: scopedUserId }),
      ...(searchParams.status && { status: searchParams.status }),
      ...(searchParams.createdAt && { createdAt: searchParams.createdAt }),
    };

    const [count, events] = await Promise.all([
      this.prisma.event.count({ where }),
      this.prisma.event.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          eventType: true,
          user: { select: { id: true, email: true } },
        },
      }),
    ]);
    return {
      data: events,
      total: count,
      page,
      limit,
    };
  }

  async findOne(id: string, jwt: JwtUser) {
    const event = await this.prisma.event.findUnique({
      where: { id, organizationId: jwt.organizationId },
      include: eventDetailInclude,
    });
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    return event;
  }

  /** Processing audit trail for the event (same org access as findOne). */
  async findLogs(id: string, jwt: JwtUser) {
    const event = await this.prisma.event.findFirst({
      where: { id, organizationId: jwt.organizationId },
      select: {
        id: true,
        logs: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, message: true, createdAt: true },
        },
      },
    });
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    return event.logs;
  }

  async findAllMy(
    page: number,
    limit: number,
    jwt: JwtUser,
    searchParams: SearchParams,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.EventWhereInput = {
      userId: jwt.userId,
      organizationId: jwt.organizationId,
      ...(searchParams.eventTypeId && {
        eventTypeId: searchParams.eventTypeId,
      }),
      ...(searchParams.status && { status: searchParams.status }),
      ...(searchParams.createdAt && { createdAt: searchParams.createdAt }),
    };
    const [count, events] = await Promise.all([
      this.prisma.event.count({
        where,
      }),
      this.prisma.event.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          eventType: true,
          user: { select: { id: true, email: true } },
        },
      }),
    ]);
    return {
      data: events,
      total: count,
      page,
      limit,
    };
  }

  async update(id: string, dto: UpdateEventDto, jwt: JwtUser) {
    const event = await this.findOne(id, jwt);
    if (event.userId !== jwt.userId) {
      throw new ForbiddenException();
    }
    return this.prisma.event.update({
      where: { id: event.id },
      data: {
        ...(dto.payload !== undefined && {
          payload: dto.payload as Prisma.InputJsonValue,
        }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
      include: eventDetailInclude,
    });
  }

  async remove(id: string, jwt: JwtUser) {
    const event = await this.findOne(id, jwt);
    if (event.userId !== jwt.userId) {
      throw new ForbiddenException();
    }
    await this.prisma.eventLog.deleteMany({ where: { eventId: event.id } });
    await this.prisma.event.delete({ where: { id: event.id } });
    return { message: 'Event deleted successfully' };
  }
}
