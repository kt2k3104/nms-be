import { createHash } from 'node:crypto';
export type TokenKind = 'access' | 'refresh';
export interface Claims {
  sub: number;
  sid: string;
  jti: string;
  ver: number;
  type: TokenKind;
  exp: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validClaims(p: unknown, kind: TokenKind): p is Claims {
  if (!p || typeof p !== 'object') return false;

  const c = p as Claims;

  return (
    c.type === kind &&
    Number.isSafeInteger(c.sub) &&
    c.sub > 0 &&
    Number.isSafeInteger(c.ver) &&
    c.ver >= 0 &&
    typeof c.sid === 'string' &&
    UUID.test(c.sid) &&
    typeof c.jti === 'string' &&
    UUID.test(c.jti) &&
    Number.isSafeInteger(c.exp) &&
    c.exp > Math.floor(Date.now() / 1000)
  );
}

export function digest(s: string) {
  return createHash('sha256').update(s).digest('hex');
}

export function sessionKey(p: Pick<Claims, 'sub' | 'sid'>) {
  return `nms:auth:session:${p.sub}:${p.sid}`;
}

// Atomic rotation with absolute session TTL preserved. Replay of an older refresh revokes the session.
export const ROTATE_SCRIPT = `local v=redis.call('GET',KEYS[1]); if not v then return 0 end; local s=cjson.decode(v); if s.refresh~=ARGV[1] then redis.call('DEL',KEYS[1]); return -1 end; local ttl=redis.call('PTTL',KEYS[1]); if ttl<=0 then return 0 end; redis.call('SET',KEYS[1],ARGV[2],'PX',ttl); return 1`;

export const LIMIT_SCRIPT = `local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n`;
