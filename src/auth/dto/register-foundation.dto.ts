import { IsEmail, IsString, MinLength } from 'class-validator';

export class RegisterFoundationDto {
  @IsString()
  @MinLength(1)
  organizationName: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;
}
