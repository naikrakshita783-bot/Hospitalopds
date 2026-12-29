import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from './db.ts';

export type UserRole = 'patient' | 'doctor' | 'receptionist' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  full_name: string;
  mobile: string;
  doctor_id: number | null;
  patient_id: number | null;
  receptionist_id: number | null;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      sessionToken?: string;
    }
  }
}

const SESSION_COOKIE_NAME = 'citycare_session';
const SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS || 168);
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

function signTokenPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
}

function encodeSignedToken(userId: number, email: string, expiresAtMs: number): string {
  const payload = JSON.stringify({
    uid: userId,
    email,
    exp: expiresAtMs,
    jti: crypto.randomBytes(12).toString('hex'),
  });
  const payloadB64 = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = signTokenPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

function verifySignedToken(token: string): { uid: number; email: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;
  const expected = signTokenPayload(payloadB64);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: unknown;
      email?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.uid !== 'number' || typeof parsed.email !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    return { uid: parsed.uid, email: parsed.email, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function createSession(userId: number): { token: string; expiresAt: string } {
  const db = getDb();
  const userRow = db
    .prepare('SELECT email FROM users WHERE id = ?')
    .get(userId) as { email: string } | undefined;
  const expiresAtMs = Date.now() + SESSION_TTL_HOURS * 3600 * 1000;
  const expiresAt = new Date(expiresAtMs).toISOString();
  const token = encodeSignedToken(userId, String(userRow?.email || ''), expiresAtMs);
  db.prepare(
    'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  ).run(token, userId, new Date().toISOString(), expiresAt);
  return { token, expiresAt };
}

const revokedTokenHashes = new Set<string>();

function hashTokenForRevocation(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function deleteSession(token: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  revokedTokenHashes.add(hashTokenForRevocation(token));
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAge = SESSION_TTL_HOURS * 3600;
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  if (isHttps) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    // Allow seamless local HTTP preview/dev testing across refresh
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`
    );
  }
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  if (isHttps) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`
    );
  }
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  return null;
}

export function loadUserByToken(token: string): AuthUser | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        u.id, u.email, u.role, u.full_name, u.mobile, s.expires_at,
        d.id AS doctor_id,
        p.id AS patient_id,
        r.id AS receptionist_id
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN doctors d ON d.user_id = u.id
      LEFT JOIN patients p ON p.user_id = u.id
      LEFT JOIN receptionists r ON r.user_id = u.id
      WHERE s.token = ?`
    )
    .get(token) as
    | {
        id: number;
        email: string;
        role: UserRole;
        full_name: string;
        mobile: string;
        expires_at: string;
        doctor_id: number | null;
        patient_id: number | null;
        receptionist_id: number | null;
      }
    | undefined;

  if (row) {
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }
    return {
      id: Number(row.id),
      email: String(row.email),
      role: row.role,
      full_name: String(row.full_name),
      mobile: String(row.mobile || ''),
      doctor_id: row.doctor_id ? Number(row.doctor_id) : null,
      patient_id: row.patient_id ? Number(row.patient_id) : null,
      receptionist_id: row.receptionist_id ? Number(row.receptionist_id) : null,
    };
  }

  // Stateless HMAC fallback for warm Vercel serverless instances sharing SESSION_SECRET
  if (revokedTokenHashes.has(hashTokenForRevocation(token))) return null;
  const claims = verifySignedToken(token);
  if (!claims || !claims.email) return null;

  const userRow = db
    .prepare(
      `SELECT
        u.id, u.email, u.role, u.full_name, u.mobile,
        d.id AS doctor_id,
        p.id AS patient_id,
        r.id AS receptionist_id
      FROM users u
      LEFT JOIN doctors d ON d.user_id = u.id
      LEFT JOIN patients p ON p.user_id = u.id
      LEFT JOIN receptionists r ON r.user_id = u.id
      WHERE u.email = ? COLLATE NOCASE`
    )
    .get(claims.email) as
    | {
        id: number;
        email: string;
        role: UserRole;
        full_name: string;
        mobile: string;
        doctor_id: number | null;
        patient_id: number | null;
        receptionist_id: number | null;
      }
    | undefined;

  if (!userRow) return null;

  return {
    id: Number(userRow.id),
    email: String(userRow.email),
    role: userRow.role,
    full_name: String(userRow.full_name),
    mobile: String(userRow.mobile || ''),
    doctor_id: userRow.doctor_id ? Number(userRow.doctor_id) : null,
    patient_id: userRow.patient_id ? Number(userRow.patient_id) : null,
    receptionist_id: userRow.receptionist_id ? Number(userRow.receptionist_id) : null,
  };
}

/**
 * Basic CSRF protection for cookie-authenticated mutations.
 * Accepts same-origin requests or explicit X-Requested-With header or Bearer auth.
 */
export function verifyMutationOrigin(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    next();
    return;
  }
  if (req.headers['x-requested-with'] === 'CityCareHMS') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(String(origin)).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    res.status(403).json({ error: 'Cross-origin mutation blocked.' });
    return;
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }
  const user = loadUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'Your session has expired. Please log in again.' });
    return;
  }
  req.authUser = user;
  req.sessionToken = token;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Access Denied: ${req.authUser.role} role is not permitted to perform this action.`,
      });
      return;
    }
    next();
  };
}
