import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Length,
  Max,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { BadRequestException } from '@nestjs/common';

export class HistoryQuery {
  @ApiPropertyOptional({ default: 60, minimum: 1, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
  @ApiPropertyOptional({ example: '2026-12-10T04:00:00Z' })
  @IsOptional()
  @IsDateString()
  from?: string;
  @ApiPropertyOptional({ example: '2026-12-10T05:00:00Z' })
  @IsOptional()
  @IsDateString()
  to?: string;
}
export class AnalyticsQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ enum: ['1m', '5m', '15m', '1h', '1d'], default: '5m' })
  @IsOptional()
  @IsIn(['1m', '5m', '15m', '1h', '1d'])
  bucket?: string;
}
export class AlertsQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,80}$/)
  site_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 80)
  device_id?: string;

  @ApiPropertyOptional({
    enum: ['open', 'acknowledged', 'resolved', 'all'],
    default: 'all',
  })
  @IsOptional()
  @IsIn(['open', 'acknowledged', 'resolved', 'all'])
  status?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000)
  offset?: number;
}

export function dateRange(from?: string, to?: string) {
  const start = from ? new Date(from) : undefined,
    end = to ? new Date(to) : undefined;

  if (
    (start && !Number.isFinite(+start)) ||
    (end && !Number.isFinite(+end)) ||
    (start && end && start >= end)
  )
    throw new BadRequestException('Invalid date range');

  return { from: start, to: end };
}
