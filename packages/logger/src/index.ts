import pino, { type Logger } from 'pino';

export type AppLogger = Logger;

export interface CreateLoggerOptions {
  readonly service: string;
  readonly level?: string;
}

export function createLogger(options: CreateLoggerOptions): AppLogger {
  return pino({
    level: options.level ?? 'info',
    base: { service: options.service },
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'password',
        'token',
        'secret',
        '*.password',
        '*.token',
      ],
      censor: '[REDACTED]',
    },
  });
}
