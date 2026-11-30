import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface SessionUser {
  uid: string;
  email: string;
  name: string;
  role: 'admin' | 'parent';
  parentId?: number;
}

export interface RefreshTokenPayload extends SessionUser {
  jti: string;
  tokenType: 'refresh';
  exp: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
      authMethod?: 'bearer' | 'cookie';
    }
  }
  var _nexviaJwtAccessFallback: string | undefined;
  var _nexviaJwtRefreshFallback: string | undefined;
}

function getAccessSecret(): string {
  const configured = (process.env.JWT_SECRET || process.env.SESSION_SECRET || '').trim();
  if (configured) return configured;
  if (!globalThis._nexviaJwtAccessFallback) {
    globalThis._nexviaJwtAccessFallback = crypto.randomBytes(32).toString('hex');
  }
  return globalThis._nexviaJwtAccessFallback;
}

function getRefreshSecret(): string {
  const configured = (process.env.JWT_REFRESH_SECRET || '').trim();
  if (configured) return configured;
  const fallbackBase = (process.env.JWT_SECRET || process.env.SESSION_SECRET || '').trim();
  if (fallbackBase) {
    return crypto.createHmac('sha256', fallbackBase).update('nexvia-refresh-key-v1').digest('hex');
  }
  if (!globalThis._nexviaJwtRefreshFallback) {
    globalThis._nexviaJwtRefreshFallback = crypto.randomBytes(32).toString('hex');
  }
  return globalThis._nexviaJwtRefreshFallback;
}

export const ACCESS_TOKEN_TTL_SEC = 15 * 60; // 15 minutes
export const REFRESH_TOKEN_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
export const ACCESS_COOKIE_NAME = 'nexvia_access';
export const REFRESH_COOKIE_NAME = 'nexvia_refresh';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function constantTimeMatch(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function signSessionToken(user: SessionUser): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), 'utf8').toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.uid,
      uid: user.uid,
      email: user.email,
      name: user.name,
      role: user.role,
      tokenType: 'access',
      ...(user.parentId !== undefined ? { parentId: user.parentId } : {}),
      iat: nowSec,
      exp: nowSec + ACCESS_TOKEN_TTL_SEC,
    }),
    'utf8'
  ).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', getAccessSecret()).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

export function signRefreshToken(user: SessionUser, jti: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), 'utf8').toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.uid,
      uid: user.uid,
      email: user.email,
      name: user.name,
      role: user.role,
      ...(user.parentId !== undefined ? { parentId: user.parentId } : {}),
      jti,
      tokenType: 'refresh',
      iat: nowSec,
      exp: nowSec + REFRESH_TOKEN_TTL_SEC,
    }),
    'utf8'
  ).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', getRefreshSecret()).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

export function verifySessionToken(token: string): SessionUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sig] = parts;
    if (!headerB64 || !payloadB64 || !sig) return null;

    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== 'HS256') return null;

    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto
      .createHmac('sha256', getAccessSecret())
      .update(signingInput)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionUser & {
      sub?: string;
      exp?: number;
      tokenType?: string;
    };
    if (payload.tokenType === 'refresh') return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || nowSec > payload.exp) return null;
    const uid = payload.uid || payload.sub;
    if (!uid || !payload.email || (payload.role !== 'admin' && payload.role !== 'parent')) {
      return null;
    }
    if (payload.role === 'parent' && (!Number.isInteger(payload.parentId) || (payload.parentId ?? 0) <= 0)) {
      return null;
    }
    return {
      uid,
      email: payload.email,
      name: payload.name || payload.email,
      role: payload.role,
      parentId: payload.parentId,
    };
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): RefreshTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sig] = parts;
    if (!headerB64 || !payloadB64 || !sig) return null;

    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
    };
    if (header.alg !== 'HS256') return null;

    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto
      .createHmac('sha256', getRefreshSecret())
      .update(signingInput)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as RefreshTokenPayload & {
      sub?: string;
    };
    if (payload.tokenType !== 'refresh' || !payload.jti) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || nowSec > payload.exp) return null;
    const uid = payload.uid || payload.sub;
    if (!uid || !payload.email || (payload.role !== 'admin' && payload.role !== 'parent')) {
      return null;
    }
    if (payload.role === 'parent' && (!Number.isInteger(payload.parentId) || (payload.parentId ?? 0) <= 0)) {
      return null;
    }
    return {
      uid,
      email: payload.email,
      name: payload.name || payload.email,
      role: payload.role,
      parentId: payload.parentId,
      jti: payload.jti,
      tokenType: 'refresh',
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (fwdProto.includes('https')) return true;
  const origin = String(req.headers.origin || '').toLowerCase();
  if (origin.startsWith('https://')) return true;
  return false;
}

function formatSetCookie(
  name: string,
  value: string,
  options: { maxAgeSec: number; path: string; https: boolean; expired?: boolean }
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path}`,
    `Max-Age=${options.maxAgeSec}`,
    ...(options.expired ? ['Expires=Thu, 01 Jan 1970 00:00:00 GMT'] : []),
    'HttpOnly',
  ];
  if (options.https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setAuthCookies(
  req: Request,
  res: Response,
  accessToken: string,
  refreshToken: string
): void {
  const https = isHttpsRequest(req);
  const cookies = [
    formatSetCookie(ACCESS_COOKIE_NAME, accessToken, {
      maxAgeSec: ACCESS_TOKEN_TTL_SEC,
      path: '/',
      https,
    }),
    formatSetCookie(REFRESH_COOKIE_NAME, refreshToken, {
      maxAgeSec: REFRESH_TOKEN_TTL_SEC,
      path: '/api/auth',
      https,
    }),
  ];
  res.setHeader('Set-Cookie', cookies);
}

export function clearAuthCookies(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const cookies = [
    formatSetCookie(ACCESS_COOKIE_NAME, '', {
      maxAgeSec: 0,
      path: '/',
      https,
      expired: true,
    }),
    formatSetCookie(REFRESH_COOKIE_NAME, '', {
      maxAgeSec: 0,
      path: '/api/auth',
      https,
      expired: true,
    }),
  ];
  res.setHeader('Set-Cookie', cookies);
}

export function verifyCookieCsrf(req: Request): boolean {
  const customHeader = req.headers['x-requested-with'];
  if (typeof customHeader === 'string' && customHeader.trim().length > 0) {
    return true;
  }
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      if (expectedHost && originHost === expectedHost) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice('Bearer '.length).trim() || null;
}

export function extractAccessCookie(req: Request): string | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[ACCESS_COOKIE_NAME] || null;
}

export function extractRefreshCookie(req: Request): string | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[REFRESH_COOKIE_NAME] || null;
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const bearer = extractBearerToken(req);
  if (bearer) {
    const verified = verifySessionToken(bearer);
    if (verified) {
      req.user = verified;
      req.authMethod = 'bearer';
    }
    next();
    return;
  }
  const cookieToken = extractAccessCookie(req);
  if (cookieToken) {
    const verified = verifySessionToken(cookieToken);
    if (verified) {
      req.user = verified;
      req.authMethod = 'cookie';
    }
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const bearer = extractBearerToken(req);
  if (bearer) {
    const verified = verifySessionToken(bearer);
    if (!verified) {
      res.status(401).json({ ok: false, error: 'Invalid or expired JWT token.' });
      return;
    }
    req.user = verified;
    req.authMethod = 'bearer';
    next();
    return;
  }

  const cookieToken = extractAccessCookie(req);
  if (!cookieToken) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return;
  }

  const method = req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    if (!verifyCookieCsrf(req)) {
      res.status(403).json({ ok: false, error: 'Cross-site request blocked.' });
      return;
    }
  }

  const verified = verifySessionToken(cookieToken);
  if (!verified) {
    res.status(401).json({ ok: false, error: 'Invalid or expired session token.' });
    return;
  }
  req.user = verified;
  req.authMethod = 'cookie';
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      res.status(403).json({ ok: false, error: 'Administrator access required.' });
      return;
    }
    next();
  });
}

export function requireParent(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'parent' || !req.user.parentId) {
      res.status(403).json({ ok: false, error: 'Parent account access required.' });
      return;
    }
    next();
  });
}
