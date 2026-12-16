import { ERROR_CODE } from '@repo/contracts';
import { DomainError } from './errors.js';

export function toCents(amount: number | string): number {
  const numeric = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(numeric)) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      'Nominal uang harus berupa angka yang valid.',
    );
  }
  return Math.round(numeric * 100);
}

export function fromCentsToDecimal(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function fromCentsToNumber(cents: number): number {
  return Number((cents / 100).toFixed(2));
}
