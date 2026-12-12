import type { Request, Response } from "express";

import { asyncHandler, ApiError } from "../../lib/api-error.js";

import { contentToText } from "../../lib/message-content.js";

import { parseBody, parseParams, parseQuery } from "../../lib/validation-helpers.js";

import {
  addMessageSchema,
  createConversationSchema,
  idParamSchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  renameConversationSchema,
} from "../../lib/validators.js";

import {
  conversationService,
  type ConversationMessageView,
  type ConversationView,
} from "../../services/conversation.service.js";

import { getAuthContext } from "../middleware/require-auth.js";

function toWireMessage(message: ConversationMessageView) {
  return {
    id: message.id,
    role: message.role,
    content: contentToText(message.content),
    createdAt: message.createdAt,
  };
}

function toWireConversation(conversation: ConversationView) {
  return {
    ...conversation,
    messages: conversation.messages?.map(toWireMessage),
  };
}

export const listConversations = asyncHandler(async (req: Request, res: Response) => {

  const { user } = getAuthContext(req);

  const { limit } = parseQuery(listConversationsQuerySchema, req.query);

  const conversations = await conversationService.list(user.id, limit);
  res.json({ conversations: conversations.map(toWireConversation) });
});

export const createConversation = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);

  const { mode, title } = parseBody(createConversationSchema, req.body);

  const conversation = await conversationService.create(user.id, mode, title ?? null);

  res.status(201).json({ conversation: toWireConversation(conversation) });
});

export const getConversation = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);

  const { id } = parseParams(idParamSchema, req.params);

  const conversation = await conversationService.getWithMessages(id, user.id);
  if (!conversation) {

    throw ApiError.notFound("Conversation not found");
  }

  res.json({ conversation: toWireConversation(conversation) });
});

export const listConversationMessages = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);
  const { id } = parseParams(idParamSchema, req.params);

  parseQuery(listMessagesQuerySchema, req.query);

  const owned = await conversationService.getOwned(id, user.id);
  if (!owned) {
    throw ApiError.notFound("Conversation not found");
  }

  const messages = await conversationService.getMessages(id);
  res.json({ messages: messages.map(toWireMessage) });
});

export const addMessage = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);
  const { id } = parseParams(idParamSchema, req.params);
  const { role, content } = parseBody(addMessageSchema, req.body);

  const conversation = await conversationService.getOwned(id, user.id);
  if (!conversation) {
    throw ApiError.notFound("Conversation not found");
  }

  const message = await conversationService.addMessage(conversation.id, role, content, {
    autoTitle: true,
  });
  res.status(201).json({ message: toWireMessage(message) });
});

export const deleteConversation = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);
  const { id } = parseParams(idParamSchema, req.params);

  const deleted = await conversationService.delete(id, user.id);
  if (!deleted) {
    throw ApiError.notFound("Conversation not found");
  }

  res.json({ deleted: 1 });
});

export const renameConversation = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);
  const { id } = parseParams(idParamSchema, req.params);
  const { title } = parseBody(renameConversationSchema, req.body);

  const renamed = await conversationService.renameOwned(id, user.id, title);
  if (!renamed) {
    throw ApiError.notFound("Conversation not found");
  }

  res.json({ conversation: toWireConversation(renamed) });
});
