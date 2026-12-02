import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    name: string | null;
  };
}

const DEMO_TOKEN_REGEX = /^demo-preview-([a-zA-Z0-9_-]{8,64})$/;

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  try {
    const demoMatch = DEMO_TOKEN_REGEX.exec(token);
    if (demoMatch) {
      req.authUser = {
        uid: `demo-${demoMatch[1]}`,
        email: `demo-${demoMatch[1].slice(0, 8)}@demo.local`,
        name: 'Demo Workspace',
      };
      next();
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@firebase.local`,
      name: decoded.name || null,
    };
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}
