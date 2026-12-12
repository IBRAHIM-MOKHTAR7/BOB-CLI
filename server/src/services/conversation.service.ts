import type { ModelMessage } from "ai";

import {
  contentToText,
  parseStoredContent,
  serializeContent,
  toModelMessages,
  type MessageContent,
} from "../lib/message-content.js";
import { conversationRepository } from "../repositories/conversation.repository.js";
import type { ConversationWithMessages } from "../repositories/conversation.repository.js";

export interface ConversationMessageView {
  id: string;
  role: string;
  content: MessageContent;
  createdAt: Date;
}

export interface ConversationView {
  id: string;
  title: string | null;
  mode: string;
  createdAt: Date;
  updatedAt: Date;
  messages?: ConversationMessageView[];
}

const TITLE_MAX_CHARS = 60;

export class ConversationService {

  async create(
    userId: string,
    mode: string = "plan",
    title: string | null = null
  ): Promise<ConversationView> {
    const conversation = await conversationRepository.create(userId, mode, title);

    return this.toView(conversation);
  }

  async getOrCreate(
    userId: string,
    conversationId: string | null = null,
    mode: string = "plan"
  ): Promise<ConversationView> {
    if (conversationId) {

      const existing = await conversationRepository.findOwnedWithMessages(conversationId, userId);
      if (existing) return this.toView(existing, { includeMessages: true });
    }

    return this.create(userId, mode);
  }

  async list(userId: string, limit = 50): Promise<ConversationView[]> {
    const conversations = await conversationRepository.listOwned(userId, limit);
    return conversations.map((conversation) =>
      this.toView(conversation, { includeMessages: true })
    );
  }

  async getWithMessages(
    conversationId: string,
    userId: string
  ): Promise<ConversationView | null> {
    const conversation = await conversationRepository.findOwnedWithMessages(conversationId, userId);
    return conversation ? this.toView(conversation, { includeMessages: true }) : null;
  }

  async getOwned(conversationId: string, userId: string): Promise<ConversationView | null> {
    const conversation = await conversationRepository.findOwned(conversationId, userId);

    return conversation ? this.toView(conversation) : null;
  }

  async addMessage(
    conversationId: string,
    role: string,
    content: MessageContent,
    options: { autoTitle?: boolean } = {}
  ): Promise<ConversationMessageView> {

    const stored = serializeContent(content);
    const message = await conversationRepository.appendMessage(conversationId, role, stored);

    if (options.autoTitle && role === "user") {
      await this.maybeAutoTitle(conversationId, stored);
    }

    return this.toMessageView(message);
  }

  async getMessages(conversationId: string): Promise<ConversationMessageView[]> {
    const messages = await conversationRepository.listMessages(conversationId);
    return messages.map((message) => this.toMessageView(message));
  }

  async listConversationMessages(
    conversationId: string,
    userId: string,
    limit?: number,
    offset?: number
  ): Promise<ConversationMessageView[] | null> {

    const owned = await conversationRepository.findOwned(conversationId, userId);
    if (!owned) return null;

    const messages = await conversationRepository.listMessages(conversationId, limit, offset);
    return messages.map((message) => this.toMessageView(message));
  }

  async delete(conversationId: string, userId: string): Promise<boolean> {
    const deleted = await conversationRepository.deleteOwned(conversationId, userId);
    return deleted > 0;
  }

  async rename(conversationId: string, title: string): Promise<void> {
    await conversationRepository.updateTitle(conversationId, title);
  }

  async renameOwned(
    conversationId: string,
    userId: string,
    title: string
  ): Promise<ConversationView | null> {
    const count = await conversationRepository.updateTitleOwned(conversationId, userId, title);

    if (count === 0) return null;

    const updated = await conversationRepository.findOwned(conversationId, userId);
    return updated ? this.toView(updated) : null;
  }

  formatForModel(messages: ConversationMessageView[]): ModelMessage[] {

    return toModelMessages(messages);
  }

  private async maybeAutoTitle(conversationId: string, firstUserText: string): Promise<void> {
    const count = await conversationRepository.countMessages(conversationId);
    if (count !== 1) return;

    const title = contentToText(parseStoredContent(firstUserText))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, TITLE_MAX_CHARS);

    if (title.length === 0) return;

    await conversationRepository.updateTitle(conversationId, title);
  }

  private toMessageView(message: {
    id: string;
    role: string;
    content: string;
    createdAt: Date;
  }): ConversationMessageView {
    return {
      id: message.id,
      role: message.role,
      content: parseStoredContent(message.content),
      createdAt: message.createdAt,
    };
  }

  private toView(
    conversation: {
      id: string;
      title: string | null;
      mode: string;
      createdAt: Date;
      updatedAt: Date;
      messages?: Array<{ id: string; role: string; content: string; createdAt: Date }>;
    },
    options: { includeMessages?: boolean } = {}
  ): ConversationView {
    const view: ConversationView = {
      id: conversation.id,
      title: conversation.title,
      mode: conversation.mode,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
    };

    if (options.includeMessages) {

      view.messages = (conversation.messages ?? []).map((message) => this.toMessageView(message));
    }

    return view;
  }
}

export const conversationService = new ConversationService();
