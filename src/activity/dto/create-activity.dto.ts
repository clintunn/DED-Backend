import { ApiProperty } from "@nestjs/swagger";
import { IsEnum, IsNotEmpty, IsString } from "class-validator";
import { ActivityType } from "generated/prisma/client";

export class CreateActivityDto {
    @ApiProperty()
    @IsEnum(ActivityType)
    @IsNotEmpty()
    type: ActivityType;

    @ApiProperty()
    @IsString()
    @IsNotEmpty()
    userId: string;

    @ApiProperty()
    @IsString()
    @IsNotEmpty()
    organizationId: string;
}   