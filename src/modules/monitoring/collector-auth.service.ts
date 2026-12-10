import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { EntityManager } from 'typeorm';
import { Collector } from '../../entities/collector.entity';
import { ID_PATTERN } from './management.dto';

export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export function newKey(): string {
  return randomBytes(32).toString('hex');
}

function equals(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

@Injectable()
export class CollectorAuthService {
  // Called within the same transaction as config/heartbeat/ingest, so disabling
  // or rotating a collector credential cannot race an authorized write.
  async authorize(
    tx: EntityManager,
    key: string,
    id?: string,
    allowLegacy = false,
  ): Promise<Collector | null> {
    if (typeof key !== 'string' || key.length < 24 || key.length > 256)
      throw new UnauthorizedException();

    if (id === undefined) {
      const expected = process.env.COLLECTOR_KEY || '';

      if (
        allowLegacy &&
        process.env.COLLECTOR_LEGACY_ENABLED !== 'false' &&
        expected.length >= 24 &&
        equals(expected, key)
      )
        return null;

      throw new UnauthorizedException();
    }

    if (typeof id !== 'string' || id.length > 80 || !ID_PATTERN.test(id))
      throw new UnauthorizedException();

    const collector = await tx
      .getRepository(Collector)
      .createQueryBuilder('c')
      .addSelect('c.key_hash')
      .where('c.id = :id', { id })
      .setLock('pessimistic_write')
      .getOne();

    if (!collector?.enabled || !equals(collector.key_hash, hashKey(key)))
      throw new UnauthorizedException();

    return collector;
  }
}
