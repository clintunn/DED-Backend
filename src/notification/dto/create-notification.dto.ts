import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationStatus, Priority } from 'generated/prisma/enums';
import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';

export class CreateNotificationDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  message: string;

  @ApiProperty()
  @IsString()
  userId: string;

  @ApiPropertyOptional({ enum: Priority })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional({ enum: NotificationStatus })
  @IsOptional()
  @IsEnum(NotificationStatus)
  status?: NotificationStatus;
}
