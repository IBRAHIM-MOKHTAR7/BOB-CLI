import { z } from "zod";

export const CONVERSATION_MODES = ["plan", "agent"] as const;

export const MESSAGE_ROLES = ["user", "assistant", "system", "tool"] as const;

const MAX_MESSAGE_CHARS = 100_000;

const MAX_TITLE_CHARS = 200;

export const idParamSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)

    .regex(/^[A-Za-z0-9_-]+$/, "Invalid id format"),
});

export const createConversationSchema = z.object({

  mode: z.enum(CONVERSATION_MODES).default("plan"),

  title: z.string().trim().min(1).max(MAX_TITLE_CHARS).nullish(),
});

export const messageContentSchema = z.union([
  z.string().max(MAX_MESSAGE_CHARS),

  z.record(z.string(), z.unknown()),

  z.array(z.unknown()).max(200),
]);

export const addMessageSchema = z.object({

  role: z.enum(MESSAGE_ROLES),
  content: messageContentSchema,
});

export const renameConversationSchema = z.object({

  title: z.string().trim().min(1).max(MAX_TITLE_CHARS),
});

export const listConversationsQuerySchema = z.object({

  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const listMessagesQuerySchema = z.object({

  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

export const deviceRedirectQuerySchema = z.object({
  user_code: z
    .string()
    .trim()

    .regex(/^[A-Z0-9-]{4,32}$/i, "Invalid device code format")

    .optional(),
});

export type CreateConversationInput = z.infer<typeof createConversationSchema>;

export type AddMessageInput = z.infer<typeof addMessageSchema>;

export type ListConversationsQuery = z.infer<typeof listConversationsQuerySchema>;
