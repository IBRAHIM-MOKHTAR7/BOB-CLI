export interface StoredMessage {

  id: string;

  role: string;

  content: string;

  createdAt: string | Date;
}

export interface CliConversation {

  id: string;

  title: string;

  mode: string;

  messages?: StoredMessage[];

  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export type ConversationWithMessages = CliConversation;
