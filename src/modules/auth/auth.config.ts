export const ACCESS_SECONDS = 900;

export const REFRESH_SECONDS = 604800;

export function validateAuthConfig() {
  const a = process.env.TOKEN_JWT_SECRET_KEY || '',
    r = process.env.REFRESH_JWT_SECRET_KEY || '';

  if (a.length < 32 || r.length < 32 || a === r)
    throw new Error(
      'Set distinct TOKEN_JWT_SECRET_KEY and REFRESH_JWT_SECRET_KEY (>=32 chars)',
    );

  if (!process.env.REDIS_PASSWORD || process.env.REDIS_PASSWORD.length < 24)
    throw new Error('Set REDIS_PASSWORD (>=24 chars)');
}
