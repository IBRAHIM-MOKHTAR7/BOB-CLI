import type { NextFunction, Request, RequestHandler, Response } from "express";

import { enforceRateLimit, type RateLimitOptions } from "../../lib/rate-limit.js";

export function rateLimitGuard(options: RateLimitOptions): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    try {

      enforceRateLimit(req, options);
      next();
    } catch (error) {

      next(error);
    }
  };
}
