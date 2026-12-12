import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class InterfaceDto {
  @IsString()
  @MaxLength(80)
  index: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  oper_status?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3)
  admin_status?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  in_bps?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  out_bps?: number;
}

export class IngestDto {
  @ApiProperty()
  @IsString()
  @Length(1, 80)
  @Matches(/^[a-zA-Z0-9_-]+$/)
  device_id: string;

  @ApiProperty()
  @IsUUID('4')
  sample_id: string;

  @ApiProperty()
  @IsString()
  @Length(1, 100)
  name: string;

  @ApiProperty()
  @IsString()
  @Length(1, 253)
  host: string;

  @ApiProperty()
  @IsIn(['simulator', 'real', 'virtual'])
  source: string;

  @ApiProperty()
  @IsDateString()
  observed_at: string;

  @ApiPropertyOptional({ description: 'Required for managed collectors' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  config_version?: number;

  @ApiProperty()
  @IsBoolean()
  snmp_ok: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  reachable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  latency_ms?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  packet_loss?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  sys_descr?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  sys_name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  uptime_s?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  cpu_pct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  memory_pct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(128)
  @ValidateNested({ each: true })
  @Type(() => InterfaceDto)
  interfaces?: InterfaceDto[];
}
