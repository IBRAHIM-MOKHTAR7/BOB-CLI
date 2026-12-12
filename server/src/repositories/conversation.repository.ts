import type { Conversation, Message } from "@prisma/client";

import prisma from "../lib/db.js";

export interface ConversationWithMessages extends Conversation {
  messages: Message[];
}

export class ConversationRepository {

  async create(userId: string, mode: string, title: string | null): Promise<Conversation> {
    return prisma.conversation.create({
      data: { userId, mode, title: title ?? `New ${mode} conversation` },
    });
  }

  async findOwnedWithMessages(
    conversationId: string,
    userId: string
  ): Promise<ConversationWithMessages | null> {

    return prisma.conversation.findFirst({
      where: { id: conversationId, userId },

      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
  }

  async findOwned(conversationId: string, userId: string): Promise<Conversation | null> {
    return prisma.conversation.findFirst({

      where: { id: conversationId, userId },

      select: {
        id: true,
        userId: true,
        mode: true,
        title: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async listOwned(userId: string, limit: number): Promise<ConversationWithMessages[]> {
    return prisma.conversation.findMany({
      where: { userId },

      orderBy: { updatedAt: "desc" },
      take: limit,
      include: { messages: { take: 1, orderBy: { createdAt: "desc" } } },
    });
  }

  async deleteOwned(conversationId: string, userId: string): Promise<number> {
    const result = await prisma.conversation.deleteMany({
      where: { id: conversationId, userId },
    });
    return result.count;
  }

  async updateTitle(conversationId: string, title: string): Promise<Conversation> {
    return prisma.conversation.update({
      where: { id: conversationId },
      data: { title },
    });
  }

  async updateTitleOwned(conversationId: string, userId: string, title: string): Promise<number> {
    const result = await prisma.conversation.updateMany({
      where: { id: conversationId, userId },
      data: { title },
    });
    return result.count;
  }

  async appendMessage(conversationId: string, role: string, storedContent: string): Promise<Message> {
    return prisma.message.create({
      data: { conversationId, role, content: storedContent },
    });
  }

  async listMessages(
    conversationId: string,
    limit?: number,
    offset?: number
  ): Promise<Message[]> {
    return prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: "asc" },

      ...(limit !== undefined ? { take: limit } : {}),
      ...(offset !== undefined ? { skip: offset } : {}),
    });
  }

  async countMessages(conversationId: string): Promise<number> {
    return prisma.message.count({ where: { conversationId } });
  }
}

export const conversationRepository = new ConversationRepository();
