import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';

export class RefreshDto {
  @ApiProperty()
  @IsString()
  @Length(20, 4096)
  refresh_token: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @Length(1, 72)
  current_password: string;

  @ApiProperty()
  @IsString()
  @Length(12, 72)
  new_password: string;
}

export class ProfileDto {
  @ApiProperty()
  @IsString()
  @Length(1, 100)
  @Matches(/\S/)
  full_name: string;
}
