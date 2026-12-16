import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

function deriveScrypt(
  password: string,
  salt: Buffer,
  options: { readonly N: number; readonly r: number; readonly p: number },
): Promise<Buffer> {
  return new Promise((resolvePromise, rejectPromise) => {
    scrypt(
      password,
      salt,
      KEY_LEN,
      { N: options.N, r: options.r, p: options.p },
      (err, derivedKey) => {
        if (err) {
          rejectPromise(err);
          return;
        }
        resolvePromise(derivedKey);
      },
    );
  });
}

export async function hashPassword(plainPassword: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await deriveScrypt(plainPassword, salt, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `$scrypt$N=${String(SCRYPT_N)},r=${String(SCRYPT_R)},p=${String(SCRYPT_P)}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export async function verifyPassword(plainPassword: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 5 || parts[1] !== 'scrypt') {
    return false;
  }

  const paramPart = parts[2] ?? '';
  const saltB64 = parts[3] ?? '';
  const hashB64 = parts[4] ?? '';

  const match = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(paramPart);
  if (!match) {
    return false;
  }

  const N = Number(match[1]);
  const r = Number(match[2]);
  const p = Number(match[3]);
  if (!Number.isSafeInteger(N) || !Number.isSafeInteger(r) || !Number.isSafeInteger(p)) {
    return false;
  }

  const salt = Buffer.from(saltB64, 'base64');
  const expected = Buffer.from(hashB64, 'base64');
  if (salt.length === 0 || expected.length === 0) {
    return false;
  }

  const actual = await deriveScrypt(plainPassword, salt, { N, r, p });
  if (actual.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(actual, expected);
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
