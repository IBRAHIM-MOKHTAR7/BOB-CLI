import { describe, expect, it } from "vitest";
import { FixedWindowRateLimiter } from "../../src/lib/rate-limit.js";

const OPTIONS = { limit: 3, windowMs: 60_000, bucket: "global" } as const;

describe("Property 2: Preservation - allow/deny sequence and remaining count for fixed window", () => {
  it("produces the expected allow/deny sequence and remaining counts", () => {
    const limiter = new FixedWindowRateLimiter();

    const expected = [
      { allowed: true, remaining: 2 },
      { allowed: true, remaining: 1 },
      { allowed: true, remaining: 0 },
      { allowed: false, remaining: 0 },
      { allowed: false, remaining: 0 },
    ];

    const observed = expected.map(() => {
      const result = limiter.check("client-a", OPTIONS);
      return { allowed: result.allowed, remaining: result.remaining };
    });

    expect(observed).toEqual(expected);
  });

  it("rejected hits still count inside the window (no early reset)", () => {
    const limiter = new FixedWindowRateLimiter();
    for (let i = 0; i < 10; i++) {
      const result = limiter.check("client-b", OPTIONS);

      expect(result.allowed).toBe(i < 3);
      expect(result.remaining).toBe(Math.max(0, OPTIONS.limit - (i + 1)));
    }
  });

  it("caller keys are independent: each caller has a separate quota", () => {
    const limiter = new FixedWindowRateLimiter();

    for (let i = 0; i < 3; i++) limiter.check("client-a", OPTIONS);
    expect(limiter.check("client-a", OPTIONS).allowed).toBe(false);

    const fresh = limiter.check("client-b", OPTIONS);
    expect(fresh.allowed).toBe(true);
    expect(fresh.remaining).toBe(2);
  });

  it("independent buckets maintain separate counters for the same key", () => {
    const limiter = new FixedWindowRateLimiter();

    for (let i = 0; i < 3; i++) limiter.check("client-a", OPTIONS);
    const other = limiter.check("client-a", { ...OPTIONS, bucket: "chat" });
    expect(other.allowed).toBe(true);
    expect(other.remaining).toBe(2);
  });

  it("all results in the same window share the same reset timestamp", () => {
    const limiter = new FixedWindowRateLimiter();
    const first = limiter.check("client-c", OPTIONS);
    for (let i = 0; i < 4; i++) {
      const result = limiter.check("client-c", OPTIONS);
      expect(result.resetAtMs).toBe(first.resetAtMs);
    }
  });
});
