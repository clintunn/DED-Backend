import { ApiPropertyOptional } from '@nestjs/swagger';
import { EventStatus } from 'generated/prisma/enums';
import { IsEnum, IsObject, IsOptional } from 'class-validator';

export class UpdateEventDto {
  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;

  @ApiPropertyOptional({ enum: EventStatus })
  @IsOptional()
  @IsEnum(EventStatus)
  status?: EventStatus;
}
