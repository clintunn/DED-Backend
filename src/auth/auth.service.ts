import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { Role } from '../../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { AcceptInviteDto } from './dto/accept-invite.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { CreateInviteDto } from './dto/create-invite.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterFoundationDto } from './dto/register-foundation.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { JwtPayload } from './types/jwt-payload';
import { JwtUser } from './types/jwt-user';
import { BCRYPT_ROUNDS } from '../common/bcrypt-constants';
import { ActivityType } from '../../generated/prisma/enums';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mailService: MailService,
  ) {}

  private normalizeEmail(email: string) {
    return email.trim().toLowerCase();
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private signAccessToken(payload: JwtPayload) {
    return this.jwt.sign(payload);
  }

  async registerFoundation(dto: RegisterFoundationDto) {
    const email = this.normalizeEmail(dto.email);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Email already registered');
    }
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const { organization, user } = await this.prisma.$transaction(
      async (tx) => {
        const organization = await tx.organization.create({
          data: { name: dto.organizationName.trim() },
        });
        const user = await tx.user.create({
          data: {
            email,
            password: passwordHash,
            role: Role.ORG_ADMIN,
            organizationId: organization.id,
          },
        });
        return { organization, user };
      },
    );

    const accessToken = this.signAccessToken({
      sub: user.id,
      email: user.email,
      organizationId: user.organizationId,
      role: user.role,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
      },
      organization: {
        id: organization.id,
        name: organization.name,
      },
    };
  }

  async login(dto: LoginDto) {
    const email = this.normalizeEmail(dto.email);
    const user = await this.prisma.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: 'insensitive',
        },
      },
      select: {
        id: true,
        email: true,
        password: true,
        role: true,
        organizationId: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const ok = await bcrypt.compare(dto.password, user.password);
    if (!ok) {
      throw new UnauthorizedException('Invalid credentials');
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      }),
      this.prisma.activityLog.create({
        data: {
          type: ActivityType.LOGIN,
          userId: user.id,
          organizationId: user.organizationId,
        },
      }),
    ]);

    const accessToken = this.signAccessToken({
      sub: user.id,
      email: user.email,
      organizationId: user.organizationId,
      role: user.role,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
      },
    };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        organizationId: true,
        createdAt: true,
        organization: {
          select: {
            id: true,
            name: true,
            createdAt: true,
          },
        },
      },
    });
    if (!user) {
      throw new UnauthorizedException();
    }
    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
        createdAt: user.createdAt,
      },
      organization: {
        id: user.organization.id,
        name: user.organization.name,
        createdAt: user.organization.createdAt,
      },
    };
  }

  async createInvite(inviter: JwtUser, dto: CreateInviteDto) {
    const email = this.normalizeEmail(dto.email);
    const role = dto.role ?? Role.USER;

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });
    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    const token = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(token);
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

    const organization = await this.prisma.organization.findUnique({
      where: { id: inviter.organizationId },
    });
    const organizationName = organization?.name ?? 'the organization';

    const invite = await this.prisma.invite.create({
      data: {
        email,
        role,
        tokenHash,
        expiresAt,
        organizationId: inviter.organizationId,
        invitedById: inviter.userId,
      },
    });

    try {
      await this.mailService.sendInviteEmail({
        to: email,
        inviteToken: token,
        organizationName,
      });
    } catch (error) {
      if (error instanceof Error) {
        this.logger.error(
          `Failed to send invite email to ${email}: ${error.message}`,
          error.stack,
        );
      }
      await this.prisma.invite.delete({ where: { id: invite.id } });
      throw new BadGatewayException('Could not send invitation email');
    }

    await this.prisma.activityLog.create({
      data: {
        type: ActivityType.CREATE_INVITE,
        userId: inviter.userId,
        organizationId: inviter.organizationId,
      },
    });

    const isDev = this.config.get<string>('NODE_ENV') !== 'production';
    return {
      id: invite.id,
      expiresAt: invite.expiresAt,
      ...(isDev ? { token } : {}),
    };
  }

  async acceptInvite(dto: AcceptInviteDto) {
    const tokenHash = this.hashToken(dto.token);
    const invite = await this.prisma.invite.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (!invite) {
      throw new NotFoundException('Invalid or expired invite');
    }

    const email = this.normalizeEmail(invite.email);
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });
    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          password: passwordHash,
          role: invite.role,
          organizationId: invite.organizationId,
        },
      });
      await tx.invite.update({
        where: { id: invite.id },
        data: { usedAt: new Date() },
      });
      await tx.activityLog.create({
        data: {
          type: ActivityType.ACCEPT_INVITE,
          userId: created.id,
          organizationId: created.organizationId,
        },
      });
      return created;
    });

    const accessToken = this.signAccessToken({
      sub: user.id,
      email: user.email,
      organizationId: user.organizationId,
      role: user.role,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
      },
    };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = this.normalizeEmail(dto.email);
    const user = await this.prisma.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: 'insensitive',
        },
      },
      select: {
        id: true,
        email: true,
        organizationId: true,
      },
    });

    if (!user) {
      return { ok: true };
    }

    await this.prisma.passwordReset.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const token = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(token);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

    const reset = await this.prisma.passwordReset.create({
      data: {
        tokenHash,
        expiresAt,
        userId: user.id,
      },
    });

    try {
      await this.mailService.sendPasswordResetEmail({
        to: user.email,
        resetToken: token,
      });
    } catch {
      await this.prisma.passwordReset.delete({ where: { id: reset.id } });
      throw new BadGatewayException('Could not send password reset email');
    }

    await this.prisma.activityLog.create({
      data: {
        type: ActivityType.PASSWORD_RESET_REQUEST,
        userId: user.id,
        organizationId: user.organizationId,
      },
    });

    const isDev = this.config.get<string>('NODE_ENV') !== 'production';
    return {
      ok: true,
      ...(isDev ? { token } : {}),
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = this.hashToken(dto.token);
    const reset = await this.prisma.passwordReset.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: {
        user: { select: { organizationId: true } },
      },
    });

    if (!reset) {
      throw new NotFoundException('Invalid or expired reset token');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: reset.userId },
        data: { password: passwordHash },
      });
      await tx.passwordReset.update({
        where: { id: reset.id },
        data: { usedAt: new Date() },
      });
      await tx.activityLog.create({
        data: {
          type: ActivityType.PASSWORD_RESET_COMPLETED,
          userId: reset.userId,
          organizationId: reset.user.organizationId,
        },
      });
    });

    return { ok: true };
  }

  async changePassword(jwt: JwtUser, dto: ChangePasswordDto) {
    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException('New password must differ from current');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: jwt.userId },
      select: {
        id: true,
        password: true,
        organizationId: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException();
    }

    const ok = await bcrypt.compare(dto.currentPassword, user.password);
    if (!ok) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { password: passwordHash },
      }),
      this.prisma.activityLog.create({
        data: {
          type: ActivityType.PASSWORD_CHANGED,
          userId: user.id,
          organizationId: user.organizationId,
        },
      }),
    ]);

    return { ok: true };
  }
}
