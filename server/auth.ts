/**
 * مصادقة Google (ID Token عبر Google Identity Services) وإدارة جلسة Cookie موقّعة بـ HMAC-SHA256.
 * بدون أي مكتبات خارجية، وبصفر استهلاك إضافي للذاكرة.
 */
import crypto from 'crypto';
import type { Request, Response } from 'express';

export interface AuthUser {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

const SESSION_COOKIE_NAME = 'anime_ledger_session';
const SESSION_MAX_AGE_SECONDS = 365 * 24 * 60 * 60; // سنة كاملة (البيانات نفسها لا تُحذف أبداً)
let ephemeralSessionSecret: string | null = null;
const configuredSessionSecret =
  process.env.SESSION_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!configuredSessionSecret && process.env.NODE_ENV === 'production') {
  console.warn(
    'SESSION_SECRET is not configured; sessions will use an ephemeral secret and become invalid after restart.'
  );
}

function getSessionSecret(): string {
  const seed = process.env.SESSION_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const fallback =
    process.env.NODE_ENV === 'test'
      ? 'anime-ledger-deterministic-test-session-secret'
      : getEphemeralSessionSecret();
  const effectiveSeed = seed || fallback;
  return crypto.createHash('sha256').update(`session-key:${effectiveSeed}`).digest('hex');
}

function getEphemeralSessionSecret(): string {
  if (!ephemeralSessionSecret) {
    ephemeralSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralSessionSecret;
}

export function getGoogleClientId(): string | null {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  return id && id.length > 10 ? id : null;
}

export function isPublicEdition(): boolean {
  return process.env.PUBLIC_EDITION !== 'false';
}

export function hashUserId(sub: string): string {
  return crypto.createHash('sha256').update(`google:${sub}`).digest('hex').slice(0, 24);
}

function signPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(payloadB64).digest('base64url');
}

export function createSessionToken(user: AuthUser): string {
  const payload = {
    sub: user.sub,
    email: user.email,
    name: user.name,
    picture: user.picture,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): AuthUser | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = signPayload(payloadB64);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      sub: parsed.sub,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      name: typeof parsed.name === 'string' ? parsed.name : parsed.email || 'مستخدم Google',
      picture: typeof parsed.picture === 'string' ? parsed.picture : null,
    };
  } catch {
    return null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!header) return map;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) map[key] = decodeURIComponent(val);
  }
  return map;
}

export function getSessionUser(req: Request): AuthUser | null {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const user = verifySessionToken(cookieToken);
    if (user) return user;
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return verifySessionToken(authHeader.slice(7).trim());
  }
  return null;
}

export function setSessionCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

/** التحقق من Google ID Token عبر نقطة Google الرسمية tokeninfo */
export async function verifyGoogleIdToken(credential: string, expectedClientId: string): Promise<AuthUser> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
      { signal: controller.signal }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) {
      throw new Error(data?.error_description || 'فشل التحقق من رمز Google.');
    }
    if (data.aud !== expectedClientId) {
      throw new Error('رمز Google غير مطابق لمعرّف التطبيق (GOOGLE_CLIENT_ID).');
    }
    if (!data.sub || typeof data.sub !== 'string') {
      throw new Error('رمز Google لا يحتوي على معرّف مستخدم صالح.');
    }
    return {
      sub: data.sub,
      email: typeof data.email === 'string' ? data.email : '',
      name: typeof data.name === 'string' ? data.name : (data.email || 'مستخدم Google'),
      picture: typeof data.picture === 'string' ? data.picture : null,
    };
  } finally {
    clearTimeout(timer);
  }
}
