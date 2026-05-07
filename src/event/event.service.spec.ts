import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from 'generated/prisma/enums';
import { JwtUser } from '../auth/types/jwt-user';
import { PrismaService } from '../prisma/prisma.service';
import { EVENTS_QUEUE } from './event.queue';
import { EventService } from './event.service';

describe('EventService', () => {
  let service: EventService;
  const prisma = {
    event: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventService,
        { provide: PrismaService, useValue: prisma },
        { provide: getQueueToken(EVENTS_QUEUE), useValue: { add: jest.fn() } },
      ],
    }).compile();

    service = module.get<EventService>(EventService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('findOne includes logs ordered ascending', async () => {
    const jwt: JwtUser = {
      userId: 'u1',
      email: 'user@example.com',
      organizationId: 'o1',
      role: Role.USER,
    };
    prisma.event.findUnique.mockResolvedValue({
      id: 'e1',
      logs: [{ id: 'l1', message: 'Worker picked event for processing', createdAt: new Date('2026-01-01') }],
      eventType: { id: 'et1', name: 'user.registered' },
      user: { id: 'u1', email: 'x@example.com' },
    });

    await service.findOne('e1', jwt);

    expect(prisma.event.findUnique).toHaveBeenCalledWith({
      where: { id: 'e1', organizationId: 'o1' },
      include: expect.objectContaining({
        logs: { orderBy: { createdAt: 'asc' } },
      }),
    });
  });

  it('findLogs returns chronologically ordered audit entries', async () => {
    const jwt: JwtUser = {
      userId: 'u1',
      email: 'user@example.com',
      organizationId: 'o1',
      role: Role.USER,
    };
    prisma.event.findFirst.mockResolvedValue({
      id: 'e1',
      logs: [
        { id: 'l1', message: 'Worker picked event for processing', createdAt: new Date('2026-01-01') },
      ],
    });

    const result = await service.findLogs('e1', jwt);

    expect(result).toHaveLength(1);
    expect(prisma.event.findFirst).toHaveBeenCalledWith({
      where: { id: 'e1', organizationId: 'o1' },
      select: {
        id: true,
        logs: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, message: true, createdAt: true },
        },
      },
    });
  });
});
