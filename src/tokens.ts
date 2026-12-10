import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import type { User } from './db.service';

/**
 * Signed login tokens. They carry the user's details, so any server instance can
 * check them without shared storage (Vercel may answer each request from a
 * different instance). Set TOKEN_SECRET in production.
 */
const SECRET = process.env.TOKEN_SECRET || 'flashycart-demo-secret';

const sign = (body: string) => createHmac('sha256', SECRET).update(body).digest('base64url');

export function signToken(user: User): string {
  const { password_hash, ...safe } = user; // never put the password hash in a token
  const body = Buffer.from(JSON.stringify({ u: safe, iat: Date.now() })).toString('base64url');
  return `${body}.${sign(body)}`;
}

/** The user inside a token, or null when the token was not signed by this server. */
export function readToken(token: string): Omit<User, 'password_hash'> | null {
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')).u ?? null;
  } catch {
    return null;
  }
}

/** A new six-digit verification code. */
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** Codes are stored hashed, tied to the user they were sent to. */
export const hashCode = (userId: number, code: string) => sign(`otp:${userId}:${code}`);

/** Demo servers send the code back so it can be shown in the app (no SMS). */
export const demoCode = (code: string) =>
  process.env.SHOW_OTP === 'false' ? {} : { otp: code, message: `Demo server: your code is ${code}` };
