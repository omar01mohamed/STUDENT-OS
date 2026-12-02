import type { NextFunction, Response } from 'express';
import type { AuthRequest } from './auth.ts';

interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  errorMessage: string;
}

export function createPerUserRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, number[]>();

  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const key = req.authUser?.uid || req.ip || 'anonymous';
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (buckets.get(key) || []).filter((ts) => ts > cutoff);

    if (recent.length >= options.maxRequests) {
      res.status(429).json({ error: options.errorMessage });
      return;
    }

    recent.push(now);
    buckets.set(key, recent);
    next();
  };
}
