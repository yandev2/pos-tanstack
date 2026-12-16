import { describe, expect, it } from 'vitest';
import { parseServerEnv } from './server.js';

describe('@repo/env parseServerEnv', () => {
  it('parses defaults and splits CORS_ALLOWED_ORIGINS cleanly', () => {
    const env = parseServerEnv({
      NODE_ENV: 'test',
      API_PORT: '4100',
      CORS_ALLOWED_ORIGINS: 'http://localhost:3100, https://pos.example.id',
    });

    expect(env.API_PORT).toBe(4100);
    expect(env.CORS_ALLOWED_ORIGINS).toEqual(['http://localhost:3100', 'https://pos.example.id']);
  });

  it('rejects AUTH_SECRET shorter than 16 chars', () => {
    expect(() => parseServerEnv({ AUTH_SECRET: 'short' })).toThrow();
  });
});
