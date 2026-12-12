import type { ZodType } from "zod";

import { ApiError } from "./api-error.js";

function parse<T>(schema: ZodType<T>, value: unknown, source: string): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  const summary = result.error.issues
    .map((issue) => `${issue.path.map(String).join(".") || source}: ${issue.message}`)
    .join("; ");
  throw ApiError.badRequest(`Invalid ${source} — ${summary}`);
}

export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  return parse(schema, body, "request body");
}

export function parseQuery<T>(schema: ZodType<T>, query: unknown): T {
  return parse(schema, query, "query parameters");
}

export function parseParams<T>(schema: ZodType<T>, params: unknown): T {
  return parse(schema, params, "path parameters");
}
