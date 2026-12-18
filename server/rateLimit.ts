/** حد طلبات بسيط في الذاكرة لكل IP (يحمي مفتاح Gemini من الاستهلاك العشوائي) */
import type { NextFunction, Request, Response } from 'express';

export function rateLimit({ windowMs, max }: { windowMs: number; max: number }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 5000) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      }
      return next();
    }

    entry.count++;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({
        text: '⏳ طلبات كثيرة خلال وقت قصير. انتظر قليلاً ثم أعد المحاولة.',
        fallback: true,
      });
    }
    next();
  };
}
