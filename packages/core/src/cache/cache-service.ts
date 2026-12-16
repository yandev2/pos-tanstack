import { createLogger, type AppLogger } from '@repo/logger';
import { Redis } from 'ioredis';

export interface AppCacheContract {
  isRedisActive(): boolean;
  getEngineName(): 'redis' | 'memory';
  getJson<T>(key: string): Promise<T | null>;
  setJson(key: string, value: unknown, ttlSeconds: number): Promise<void>;
  getVersion(namespaceKey: string): Promise<number>;
  bumpVersion(namespaceKey: string): Promise<number>;
  close(): Promise<void>;
}

interface MemoryEntry {
  readonly value: string;
  readonly expiresAt: number;
}

const MAX_MEMORY_ENTRIES = 2000;

export function createCacheService(options?: {
  readonly redisUrl?: string | undefined;
  readonly isProduction?: boolean;
  readonly logger?: AppLogger;
}): AppCacheContract {
  const logger = options?.logger ?? createLogger({ service: 'cache' });
  const memory = new Map<string, MemoryEntry>();
  const memoryVersions = new Map<string, number>();

  let redis: Redis | null = null;
  if (options?.redisUrl) {
    const client = new Redis(options.redisUrl, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    client.on('error', (err) => {
      logger.warn({ err: err.message }, 'Redis cache error, falling back to in-memory cache');
    });
    client.on('ready', () => {
      logger.info('Redis cache connected and active');
    });
    redis = client;
  } else if (options?.isProduction) {
    logger.warn('REDIS_URL is not set in production; using bounded in-memory cache fallback');
  }

  function pruneMemory(now = Date.now()): void {
    if (memory.size < MAX_MEMORY_ENTRIES) return;
    for (const [k, entry] of memory.entries()) {
      if (now > entry.expiresAt) {
        memory.delete(k);
      }
    }
    while (memory.size >= MAX_MEMORY_ENTRIES) {
      const oldest = memory.keys().next().value;
      if (oldest === undefined) break;
      memory.delete(oldest);
    }
  }

  function redisReady(): Redis | null {
    return redis !== null && redis.status === 'ready' ? redis : null;
  }

  return {
    isRedisActive() {
      return redisReady() !== null;
    },

    getEngineName() {
      return redisReady() !== null ? 'redis' : 'memory';
    },

    async getJson<T>(key: string): Promise<T | null> {
      const r = redisReady();
      if (r) {
        try {
          const raw = await r.get(key);
          return raw ? (JSON.parse(raw) as T) : null;
        } catch {
          return null;
        }
      }
      const entry = memory.get(key);
      if (!entry) return null;
      if (Date.now() > entry.expiresAt) {
        memory.delete(key);
        return null;
      }
      return JSON.parse(entry.value) as T;
    },

    async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
      const serialized = JSON.stringify(value);
      const safeTtl = Math.max(1, Math.floor(ttlSeconds));
      const r = redisReady();
      if (r) {
        try {
          await r.set(key, serialized, 'EX', safeTtl);
          return;
        } catch {
          // fall back cleanly to memory
        }
      }
      pruneMemory();
      memory.set(key, {
        value: serialized,
        expiresAt: Date.now() + safeTtl * 1000,
      });
    },

    async getVersion(namespaceKey: string): Promise<number> {
      const r = redisReady();
      if (r) {
        try {
          const raw = await r.get(namespaceKey);
          const parsed = raw ? Number.parseInt(raw, 10) : 1;
          return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
        } catch {
          // fall back cleanly
        }
      }
      return memoryVersions.get(namespaceKey) ?? 1;
    },

    async bumpVersion(namespaceKey: string): Promise<number> {
      const nextLocal = (memoryVersions.get(namespaceKey) ?? 1) + 1;
      memoryVersions.set(namespaceKey, nextLocal);

      const r = redisReady();
      if (r) {
        try {
          return await r.incr(namespaceKey);
        } catch {
          // fall back cleanly
        }
      }
      return nextLocal;
    },

    async close(): Promise<void> {
      if (redis) {
        await redis.quit().catch(() => undefined);
        redis = null;
      }
      memory.clear();
      memoryVersions.clear();
    },
  };
}
