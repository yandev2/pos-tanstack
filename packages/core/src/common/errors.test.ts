import { ERROR_CODE } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { DomainError, sanitizePublicErrorMessage, toSafeUserErrorMessage } from './errors.js';

describe('@repo/core error sanitization', () => {
  it('blocks raw SQL, Drizzle/Postgres errors, and stack/path leaks', () => {
    const fallback = 'Terjadi kesalahan internal.';
    expect(
      sanitizePublicErrorMessage(
        'Failed query: select "inbound_entries"."id" from "inbound_entries"',
        fallback,
      ),
    ).toBe(fallback);
    expect(
      sanitizePublicErrorMessage('PostgresError: column "voided_qty" does not exist', fallback),
    ).toBe(fallback);
    expect(sanitizePublicErrorMessage('connect ECONNREFUSED 127.0.0.1:5432', fallback)).toBe(
      fallback,
    );
    expect(
      sanitizePublicErrorMessage(
        'at file:///var/www/app/node_modules/drizzle-orm/index.js',
        fallback,
      ),
    ).toBe(fallback);
  });

  it('allows safe DomainError messages while collapsing unexpected runtime errors', () => {
    const domainErr = new DomainError(
      ERROR_CODE.ValidationError,
      400,
      'Tanggal awal tidak boleh lebih besar dari tanggal akhir.',
    );
    expect(toSafeUserErrorMessage(domainErr, 'Gagal.')).toBe(
      'Tanggal awal tidak boleh lebih besar dari tanggal akhir.',
    );

    const rawDbErr = new Error('Failed query: select "users"."password_hash" from "users"');
    expect(toSafeUserErrorMessage(rawDbErr, 'Proses gagal.')).toBe('Proses gagal.');
  });
});
