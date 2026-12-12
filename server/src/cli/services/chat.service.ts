import type { ModelMessage } from "ai";

import {
  toModelMessages,
  type MessageContent,
} from "../../lib/message-content.js";

import { apiRequest, ApiRequestError } from "../lib/api-client.js";

interface ApiMessage {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

interface ApiConversation {
  id: string;
  title: string | null;
  mode: string;
  createdAt: string;
  updatedAt: string;
  messages?: ApiMessage[];
}

interface ConversationEnvelope {
  conversation: ApiConversation;
}

interface ConversationsEnvelope {
  conversations: ApiConversation[];
}

interface MessagesEnvelope {
  messages: ApiMessage[];
}

export class ChatService {

  async getOrCreateConversation(
    conversationId: string | null = null,
    mode: string = "plan"
  ) {
    if (conversationId) {
      try {
        const { conversation } = await apiRequest<ConversationEnvelope>(
          `/api/conversations/${conversationId}`
        );
        return conversation;
      } catch (error) {

        if (!(error instanceof ApiRequestError && error.code === "NOT_FOUND")) {
          throw error;
        }
      }
    }

    const { conversation } = await apiRequest<ConversationEnvelope>(
      "/api/conversations",
      { method: "POST", body: { mode } }
    );
    return conversation;
  }

  async getMessages(conversationId: string) {
    const { messages } = await apiRequest<MessagesEnvelope>(
      `/api/conversations/${conversationId}/messages`
    );
    return messages;
  }

  async addMessage(conversationId: string, role: string, content: MessageContent) {
    const { message } = await apiRequest<{ message: ApiMessage }>(
      `/api/conversations/${conversationId}/messages`,
      { method: "POST", body: { role, content } }
    );
    return message;
  }

  async updateTitle(conversationId: string, title: string) {
    const { conversation } = await apiRequest<ConversationEnvelope>(
      `/api/conversations/${conversationId}`,
      { method: "PATCH", body: { title } }
    );
    return conversation;
  }

  async list(limit = 50) {
    const { conversations } = await apiRequest<ConversationsEnvelope>(
      "/api/conversations",
      { query: { limit } }
    );
    return conversations;
  }

  async deleteConversation(conversationId: string) {
    await apiRequest<{ deleted: number }>(`/api/conversations/${conversationId}`, {
      method: "DELETE",
    });
  }

  formatMessagesForAI(
    messages: Array<{ role: string; content: string | MessageContent }>
  ): ModelMessage[] {
    return toModelMessages(messages);
  }
}

export const chatService = new ChatService();
