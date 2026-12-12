import type { Request, Response } from "express";

import { ApiError } from "./api-error.js";

interface CounterWindow {
  count: number;
  resetAtMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
}

export interface RateLimitOptions {

  limit: number;

  windowMs: number;

  bucket?: string;
}

export class FixedWindowRateLimiter {

  private readonly windows = new Map<string, CounterWindow>();
  private lastSweepMs = Date.now();

  check(key: string, options: RateLimitOptions): RateLimitResult {
    const now = Date.now();

    this.sweepExpired(now);

    const bucketKey = `${options.bucket ?? "default"}:${key}`;
    const existing = this.windows.get(bucketKey);

    if (!existing || existing.resetAtMs <= now) {
      const resetAtMs = now + options.windowMs;
      this.windows.set(bucketKey, { count: 1, resetAtMs });
      return { allowed: true, limit: options.limit, remaining: options.limit - 1, resetAtMs };
    }

    existing.count += 1;
    const remaining = Math.max(0, options.limit - existing.count);
    return {
      allowed: existing.count <= options.limit,
      limit: options.limit,
      remaining,
      resetAtMs: existing.resetAtMs,
    };
  }

  private sweepExpired(now: number): void {

    if (now - this.lastSweepMs < 60_000) return;
    this.lastSweepMs = now;
    for (const [key, window] of this.windows) {
      if (window.resetAtMs <= now) this.windows.delete(key);
    }
  }

  reset(): void {
    this.windows.clear();
  }
}

export const rateLimiter = new FixedWindowRateLimiter();

export function rateLimitKey(req: Request): string {

  return req.auth?.user.id ?? req.ip ?? "anonymous";
}

export function enforceRateLimit(req: Request, options: RateLimitOptions): void {
  const result = rateLimiter.check(rateLimitKey(req), options);
  if (result.allowed) return;

  const retryAfterSeconds = Math.max(1, Math.ceil((result.resetAtMs - Date.now()) / 1000));
  throw new ApiError(
    429,
    "TOO_MANY_REQUESTS",
    `Too many requests — retry in ${retryAfterSeconds}s`
  );
}

export function applyRateLimitHeaders(res: Response, result: RateLimitResult): void {

  res.setHeader("RateLimit-Limit", String(result.limit));
  res.setHeader("RateLimit-Remaining", String(result.remaining));

  res.setHeader("RateLimit-Reset", String(Math.ceil(result.resetAtMs / 1000)));
}
