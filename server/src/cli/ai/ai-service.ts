import { generateObject, isStepCount, streamText } from "ai";

import type { LanguageModel, ModelMessage, ToolSet } from "ai";

import type { ZodType } from "zod";

import { logger } from "../../lib/logger.js";

import {
  createModel,
  createModelFromUserConfig,
  type ResolvedAIConfig,
} from "./model.factory.js";

const log = logger.child("ai");

const PLAN_TEMPERATURE = 0.3;

const CHAT_TEMPERATURE = 0.5;

const DEFAULT_MAX_OUTPUT_TOKENS = 32_768;

const DEFAULT_MAX_STEPS = 20;

const MAX_RETRIES = 3;

export interface ToolCallSummary {

  toolName: string;

  toolCallId: string;

  input: unknown;
}

export interface ToolResultSummary {

  toolName: string;

  toolCallId: string;

  output: unknown;
}

export interface StreamRequest {

  messages: ModelMessage[];

  system?: string;

  tools?: ToolSet;

  onTextChunk?: (chunk: string) => void;

  onToolCall?: (call: ToolCallSummary) => void;

  temperature?: number;

  maxOutputTokens?: number;

  maxSteps?: number;

  abortSignal?: AbortSignal;

  onStatus?: (message: string) => void;
}

export interface StreamResult {

  content: string;

  finishReason: string;

  usage: unknown;

  toolCalls: ToolCallSummary[];

  toolResults: ToolResultSummary[];

  steps: number;
}

export interface StructuredGenerationOptions {

  onStatus?: (message: string) => void;
}

function isQuotaError(error: unknown): boolean {

  if (typeof error !== "object" || error === null) {
    return /quota|RESOURCE_EXHAUSTED|429/i.test(String(error));
  }
  const status = (error as { statusCode?: number }).statusCode;
  const message = (error as { message?: string }).message ?? "";

  return status === 429 || /quota|RESOURCE_EXHAUSTED|429/i.test(message);
}

function isOverloadedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (/high demand|overloaded|UNAVAILABLE/i.test(message)) return true;
  if (typeof error !== "object" || error === null) return false;
  return (error as { statusCode?: number }).statusCode === 503;
}

function isSchemaMismatchError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : "";
  return (
    name === "NoObjectGeneratedError" ||
    /did not match schema|No object generated/i.test(message)
  );
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unknown AI provider error";
}

function quotaExceededError(cause: unknown): Error {
  return new Error(
    "AI provider quota exceeded (HTTP 429). " +
      "Run 'BOB setup' to pick a model with a free tier, or enable billing on the provider.",
    { cause }
  );
}

function modelOverloadedError(model: string | undefined, cause: unknown): Error {
  return new Error(
    `The model "${model}" is temporarily overloaded ` +
      `(HTTP 503 — "high demand"). It usually recovers within a minute; ` +
      `try again, or run 'BOB setup' to switch models.`,
    { cause }
  );
}

export class AIService {

  private model: LanguageModel | null = null;

  private fallbackModelInstance: LanguageModel | null = null;

  private config: ResolvedAIConfig | null = null;

  private initPromise: Promise<void> | null = null;

  async init(): Promise<this> {
    if (this.model) return this;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const { model, config } = await createModelFromUserConfig();
        this.model = model;
        this.config = config;
        log.debug(`provider=${config.provider} model=${config.model}`);
      })().catch((error: unknown) => {
        this.initPromise = null;
        throw error;
      });
    }
    await this.initPromise;
    return this;
  }

  static async create(): Promise<AIService> {
    return new AIService().init();
  }

  get provider(): string | null {
    return this.config?.provider ?? null;
  }

  get modelId(): string | null {
    return this.config?.model ?? null;
  }

  async stream(request: StreamRequest): Promise<StreamResult> {

    await this.init();

    let emittedOutput = false;
    const guarded: StreamRequest = {
      ...request,
      onTextChunk: (chunk) => {
        emittedOutput = true;
        request.onTextChunk?.(chunk);
      },
      onToolCall: (call) => {
        emittedOutput = true;
        request.onToolCall?.(call);
      },
    };

    try {
      return await this.performStream(guarded);
    } catch (error) {
      if (isQuotaError(error)) {
        throw quotaExceededError(error);
      }

      if (isOverloadedError(error) && !emittedOutput) {
        const recovered = await this.runWithFallbackModel(
          request.onStatus,
          (fallbackModel) => this.performStream(request, fallbackModel)
        );
        if (recovered.ok) return recovered.value;
        throw modelOverloadedError(this.config?.model, error);
      }

      throw new Error(`AI request failed: ${describeError(error)}`, { cause: error });
    }
  }

  private async performStream(
    request: StreamRequest,
    model: LanguageModel = this.model as LanguageModel
  ): Promise<StreamResult> {
    let streamError: unknown = null;

    const hasTools = request.tools !== undefined && Object.keys(request.tools).length > 0;
    const result = streamText({
      model,

      system: request.system,
      messages: request.messages,
      tools: request.tools,
      temperature: request.temperature ?? (hasTools ? PLAN_TEMPERATURE : CHAT_TEMPERATURE),
      maxOutputTokens: request.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,

      maxRetries: MAX_RETRIES,

      stopWhen: isStepCount(request.maxSteps ?? DEFAULT_MAX_STEPS),
      abortSignal: request.abortSignal,
      onError: ({ error }) => {

        streamError = error;
      },
    });

    let content = "";
    const toolCalls: ToolCallSummary[] = [];
    const toolResults: ToolResultSummary[] = [];

    for await (const part of result.fullStream) {
      if (part.type === "text-delta") {
        content += part.text;
        request.onTextChunk?.(part.text);
      } else if (part.type === "tool-call") {
        const summary: ToolCallSummary = {
          toolName: part.toolName,
          toolCallId: part.toolCallId,
          input: part.input,
        };
        toolCalls.push(summary);
        request.onToolCall?.(summary);
      } else if (part.type === "tool-result") {
        toolResults.push({
          toolName: part.toolName,
          toolCallId: part.toolCallId,
          output: part.output,
        });
      } else if (part.type === "error") {
        streamError = part.error;
      }
    }

    const [finishReason, usage, steps] = await Promise.all([
      result.finishReason,
      result.usage,
      result.steps,
    ]);

    if (streamError) throw streamError;

    return {
      content,
      finishReason: String(finishReason),
      usage,
      toolCalls,
      toolResults,
      steps: steps.length,
    };
  }

  async complete(request: Omit<StreamRequest, "onTextChunk" | "onToolCall">): Promise<string> {
    const result = await this.stream(request);
    return result.content;
  }

  async generateStructured<T>(
    schema: ZodType<T>,
    prompt: string,
    options: StructuredGenerationOptions = {}
  ): Promise<T> {
    await this.init();
    try {
      const result = await generateObject({
        model: this.model as LanguageModel,
        schema,
        prompt,
        maxRetries: MAX_RETRIES,
      });
      return result.object as T;
    } catch (error) {

      if (isQuotaError(error)) {
        throw quotaExceededError(error);
      }

      if (isOverloadedError(error)) {
        const recovered = await this.runWithFallbackModel(
          options.onStatus,
          async (fallbackModel) => {
            const retried = await generateObject({
              model: fallbackModel,
              schema,
              prompt,
              maxRetries: MAX_RETRIES,
            });
            return retried.object as T;
          }
        );
        if (recovered.ok) return recovered.value;
        throw modelOverloadedError(this.config?.model, error);
      }

      if (isSchemaMismatchError(error)) {
        options.onStatus?.("↻ Response did not match schema — retrying with stricter JSON instructions…");
        const strictPrompt = [
          prompt,
          "",
          "IMPORTANT: Reply with ONLY one JSON object that exactly matches the required schema.",
          "No markdown, no code fences, no commentary before or after the JSON.",
        ].join("\n");
        try {
          const retry = await generateObject({
            model: this.model as LanguageModel,
            schema,
            prompt: strictPrompt,
            maxRetries: MAX_RETRIES,
          });
          return retry.object as T;
        } catch (retryError) {
          throw new Error(`Structured generation failed: ${describeError(retryError)}`, { cause: retryError });
        }
      }

      throw new Error(`Structured generation failed: ${describeError(error)}`, { cause: error });
    }
  }

  private async ensureFallbackModel(): Promise<LanguageModel | null> {
    const config = this.config;
    const fallbackId = config?.fallbackModel;

    if (!config || !fallbackId || fallbackId === config.model) {
      return null;
    }
    if (!this.fallbackModelInstance) {
      try {

        this.fallbackModelInstance = await createModel({ ...config, model: fallbackId });
      } catch (error) {

        log.debug(`Could not build fallback model "${fallbackId}": ${describeError(error)}`);
        return null;
      }
    }
    return this.fallbackModelInstance ?? null;
  }

  private async runWithFallbackModel<T>(
    onStatus: ((message: string) => void) | undefined,
    runner: (fallbackModel: LanguageModel) => Promise<T>
  ): Promise<{ ok: true; value: T } | { ok: false }> {
    const config = this.config;
    const fallbackId = config?.fallbackModel;
    const fallbackModel = await this.ensureFallbackModel();
    if (!config || !fallbackModel || !fallbackId) {
      return { ok: false };
    }

    onStatus?.(`🔁 "${config.model}" is overloaded — retrying with "${fallbackId}"…`);

    try {
      return { ok: true, value: await runner(fallbackModel) };
    } catch (error) {
      log.debug(`Fallback model "${fallbackId}" also failed: ${describeError(error)}`);
      return { ok: false };
    }
  }
}
