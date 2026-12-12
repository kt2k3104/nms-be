import { PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
export const HOST_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/;
export const PROFILES = ['auto', 'generic-snmp', 'cisco-ios', 'linux'];
export const SOURCES = ['simulator', 'virtual', 'real'];

export class CreateCollectorDto {
  @ApiPropertyOptional({ example: 'default-site' })
  @IsOptional()
  @IsString()
  @Length(1, 80)
  @Matches(ID_PATTERN)
  site_id?: string;

  @ApiProperty({ example: 'collector-01' })
  @IsString()
  @Length(1, 80)
  @Matches(ID_PATTERN)
  id: string;

  @ApiProperty({ example: 'Main lab' })
  @IsString()
  @Length(1, 100)
  @Matches(/\S/)
  name: string;

  @ApiPropertyOptional({ default: 15 })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(3600)
  poll_seconds?: number;
}

export class PatchCollectorDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 100)
  @Matches(/\S/)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(3600)
  poll_seconds?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class HeartbeatDto {
  @ApiPropertyOptional({ example: '0.3.0' })
  @IsOptional()
  @IsString()
  @Length(1, 40)
  version?: string;
}

export class DeviceConfigDto {
  @ApiProperty({ example: 'collector-01' })
  @IsString()
  @Length(1, 80)
  @Matches(ID_PATTERN)
  collector_id: string;

  @ApiProperty({ example: 'Cisco Router 01' })
  @IsString()
  @Length(1, 100)
  @Matches(/\S/)
  name: string;

  @ApiProperty({ example: '172.30.250.11' })
  @IsString()
  @Length(1, 253)
  @Matches(HOST_PATTERN)
  host: string;

  @ApiProperty({ enum: SOURCES })
  @IsIn(SOURCES)
  source: string;

  @ApiProperty({ enum: PROFILES })
  @IsIn(PROFILES)
  profile: string;

  @ApiPropertyOptional({ default: 161 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  snmp_port?: number;

  @ApiPropertyOptional({ default: 'lab-public' })
  @IsOptional()
  @IsString()
  @Length(1, 80)
  @Matches(ID_PATTERN)
  credential_ref?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class CreateDeviceDto extends DeviceConfigDto {
  @ApiPropertyOptional({ example: 'default-site' })
  @IsOptional()
  @IsString()
  @Length(1, 80)
  @Matches(ID_PATTERN)
  site_id?: string;

  @ApiProperty({ example: 'router-01' })
  @IsString()
  @Length(1, 80)
  @Matches(ID_PATTERN)
  id: string;
}

export class PatchDeviceDto extends PartialType(DeviceConfigDto) {}

export class PatchRuleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(600000)
  threshold?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class MonitoringStatusDto {
  @ApiProperty()
  @IsBoolean()
  enabled: boolean;
}

export class PollingIntervalDto {
  @ApiProperty()
  @IsInt()
  @Min(5)
  @Max(3600)
  poll_seconds: number;
}
