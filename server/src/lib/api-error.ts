import type { NextFunction, Request, RequestHandler, Response } from "express";

import { ZodError } from "zod";

import { logger } from "./logger.js";

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "PAYLOAD_TOO_LARGE"
  | "TOO_MANY_REQUESTS"
  | "INTERNAL";

export interface ApiErrorBody {
  error: string;
  code: ApiErrorCode;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;

  constructor(status: number, code: ApiErrorCode, message: string) {
    super(message);

    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }

  static badRequest(message = "Invalid request"): ApiError {
    return new ApiError(400, "BAD_REQUEST", message);
  }

  static unauthorized(message = "Unauthorized"): ApiError {
    return new ApiError(401, "UNAUTHORIZED", message);
  }

  static forbidden(message = "Forbidden"): ApiError {
    return new ApiError(403, "FORBIDDEN", message);
  }

  static notFound(message = "Not found"): ApiError {
    return new ApiError(404, "NOT_FOUND", message);
  }

  static tooManyRequests(message = "Too many requests — slow down"): ApiError {
    return new ApiError(429, "TOO_MANY_REQUESTS", message);
  }
}

export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {

    handler(req, res, next).catch(next);
  };
}

export function notFoundHandler(_req: Request, res: Response): void {
  const body: ApiErrorBody = { error: "Route not found", code: "NOT_FOUND" };
  res.status(404).json(body);
}

function isPayloadTooLarge(error: unknown): boolean {

  return (
    typeof error === "object" &&
    error !== null &&
    (error as { type?: unknown }).type === "entity.too.large"
  );
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {

  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    const body: ApiErrorBody = { error: error.message, code: error.code };
    res.status(error.status).json(body);
    return;
  }

  if (error instanceof ZodError) {
    const summary = error.issues
      .map((issue) => `${issue.path.map(String).join(".") || "body"}: ${issue.message}`)
      .join("; ");
    const body: ApiErrorBody = {
      error: `Validation failed — ${summary}`,
      code: "BAD_REQUEST",
    };
    res.status(400).json(body);
    return;
  }

  if (isPayloadTooLarge(error)) {
    const body: ApiErrorBody = {
      error: "Request body is too large",
      code: "PAYLOAD_TOO_LARGE",
    };
    res.status(413).json(body);
    return;
  }

  logger.error("[api] Unhandled error:", error);
  const body: ApiErrorBody = { error: "Internal server error", code: "INTERNAL" };
  res.status(500).json(body);
}
