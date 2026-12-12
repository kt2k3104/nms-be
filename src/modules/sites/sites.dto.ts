import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsString,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';

export class CreateSiteDto {
  @ApiProperty({ example: 'network-lab' })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,80}$/)
  id: string;

  @ApiProperty()
  @IsString()
  @Length(1, 100)
  @Matches(/\S/)
  name: string;

  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Length(0, 200)
  location?: string;

  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Length(0, 2000)
  description?: string;
}

export class PatchSiteDto {
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Length(1, 100)
  @Matches(/\S/)
  name?: string;

  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Length(0, 200)
  location?: string;

  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Length(0, 2000)
  description?: string;
}

export class AssignSitesDto {
  @ApiProperty({ type: [String], example: ['default-site'] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @Matches(/^[A-Za-z0-9_-]{1,80}$/, { each: true })
  site_ids: string[];
}
