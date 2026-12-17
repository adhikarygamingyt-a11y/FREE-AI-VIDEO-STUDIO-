import fs from 'fs';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface AuthenticatedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoURL?: string;
}

export interface AuthenticatedRequest extends Request {
  caller?: AuthenticatedCaller;
}

export const OFFICIAL_OWNER_EMAIL = 'adhikarygamingyt@gmail.com';
const DEFAULT_PRIMARY_ADMIN_EMAIL = OFFICIAL_OWNER_EMAIL;

function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (
      typeof raw?.projectId === 'string' &&
      raw.projectId.length > 0 &&
      raw.projectId !== 'remixed-project-id'
    ) {
      return raw.projectId;
    }
  } catch {
    return null;
  }
  return null;
}

function getFirebaseAdminAuth() {
  const projectId = loadFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase projectId is not configured in firebase-applet-config.json');
  }
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

export function getPrimaryAdminEmail(): string {
  return (process.env.ADMIN_EMAIL || DEFAULT_PRIMARY_ADMIN_EMAIL).trim().toLowerCase();
}

export function isVerifiedOwnerEmail(email: string, emailVerified: boolean): boolean {
  return Boolean(emailVerified && email.trim().toLowerCase() === OFFICIAL_OWNER_EMAIL);
}

export async function verifyBearerToken(authHeader: string | undefined): Promise<AuthenticatedCaller> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing or malformed Authorization Bearer token.');
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    throw new Error('Empty authentication token.');
  }
  const adminAuth = getFirebaseAdminAuth();
  const decoded = await adminAuth.verifyIdToken(idToken);
  const email = (decoded.email ?? '').toLowerCase();
  if (!decoded.uid || !email) {
    throw new Error('Verified account must have an associated email address.');
  }
  return {
    uid: decoded.uid,
    email,
    emailVerified: Boolean(decoded.email_verified),
    displayName: typeof decoded.name === 'string' && decoded.name.trim() ? decoded.name.trim() : email.split('@')[0],
    photoURL: typeof decoded.picture === 'string' ? decoded.picture : undefined,
  };
}

export function requireAuth(checkUserActive: (uid: string) => { allowed: boolean; reason?: string }) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const caller = await verifyBearerToken(req.headers.authorization);
      const accountCheck = checkUserActive(caller.uid);
      if (!accountCheck.allowed) {
        res.status(403).json({ error: accountCheck.reason || 'Account access restricted.' });
        return;
      }
      req.caller = caller;
      next();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unauthorized';
      res.status(401).json({ error: msg });
    }
  };
}

export function requireAdmin(isUidOrEmailAdmin: (uid: string, email: string, emailVerified: boolean) => boolean) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const caller = await verifyBearerToken(req.headers.authorization);
      if (!isUidOrEmailAdmin(caller.uid, caller.email, caller.emailVerified)) {
        res.status(403).json({ error: 'Administrator authorization required.' });
        return;
      }
      req.caller = caller;
      next();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unauthorized';
      res.status(401).json({ error: msg });
    }
  };
}
