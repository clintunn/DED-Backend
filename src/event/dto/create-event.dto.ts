import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateEventDto {
  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  payload: Record<string, unknown>;

  @ApiProperty()
  @IsString()
  eventTypeId: string;

  @ApiPropertyOptional({
    description: 'Defaults to the authenticated user. Org admins may set another user in the same organization.',
  })
  @IsOptional()
  @IsString()
  userId?: string;
}
