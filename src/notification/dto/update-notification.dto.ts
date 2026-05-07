import { ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationStatus, Priority } from 'generated/prisma/enums';
import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdateNotificationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  message?: string;

  @ApiPropertyOptional({ enum: Priority })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional({ enum: NotificationStatus })
  @IsOptional()
  @IsEnum(NotificationStatus)
  status?: NotificationStatus;
}
