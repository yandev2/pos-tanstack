import { describe, expect, it } from 'vitest';
import { createLogger } from './index.js';

describe('@repo/logger', () => {
  it('creates a pino logger with configured service and level', () => {
    const logger = createLogger({ service: 'pos-test', level: 'silent' });
    expect(logger.level).toBe('silent');
    expect(typeof logger.info).toBe('function');
  });
});
