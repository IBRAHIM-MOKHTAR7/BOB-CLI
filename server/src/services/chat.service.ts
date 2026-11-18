/**
 * خدمة الدردشة الخاصة بالـ CLI (Chat Service).
 *
 * غلاف رقيق فوق `apiRequest` — عميل HTTP الموحّد — يستهلكه أوضاع الدردشة
 * التفاعلية. محادثات CLI تُخزَّن على الخادم عبر `/api/conversations` تماماً
 * مثل عميل الويب؛ الخادم هو من يفرض المصادقة وملكية المحادثة، فلا يحتاج
 * CLI إلى DATABASE_URL أو PrismaClient على جهاز المستخدم.
 */

// نوع رسائل النموذج من AI SDK؛ نوع فقط فلا حاجة لقيمة وقت التشغيل.
import type { ModelMessage } from "ai";
// دوال ترميز/فك ترميز المحتوى المشتركة بين الخادم والـ CLI.
import {
  toModelMessages,
  type MessageContent,
} from "../lib/message-content.js";
// عميل HTTP الموحّد: عنوان أساس واحد، bearer token، ومهلة وأخطاء موحّدة.
import { apiRequest, ApiRequestError } from "../cli/lib/api-client.js";

/** رسالة كما يعيدها الـ API (المحتوى نص مسطّح دائماً في صيغة النقل). */
interface ApiMessage {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

/** محادثة كما يعيدها الـ API؛ `messages` موجودة فقط في استجابة التفصيل. */
interface ApiConversation {
  id: string;
  title: string | null;
  mode: string;
  createdAt: string;
  updatedAt: string;
  messages?: ApiMessage[];
}

/** غلاف الاستجابات القياسي الذي تستخدمه نقاط `/api/conversations`. */
interface ConversationEnvelope {
  conversation: ApiConversation;
}

interface ConversationsEnvelope {
  conversations: ApiConversation[];
}

/** واجهة الـ CLI إلى المحادثات عبر الـ API: إنشاء، قراءة، إضافة، تسمية، حذف. */
export class ChatService {
  /**
   * يجلب محادثة موجودة أو ينشئ واحدة جديدة.
   *
   * الهوية تأتي من توكن الجلسة داخل `apiRequest`، لا من معامل — فكل
   * محادثة تُطلب هنا مقيّدة تلقائياً بمستخدم التوكن على الخادم.
   */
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
        // 404 تعني أن المعرّف غير موجود أو ليس للمستخدم — نكمل للإنشاء
        // تماماً كما كان `getOrCreate` في الخدمة القديمة يفعل.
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

  /** كل رسائل محادثة، من الأقدم إلى الأحدث. */
  async getMessages(conversationId: string) {
    const { conversation } = await apiRequest<ConversationEnvelope>(
      `/api/conversations/${conversationId}`
    );
    return conversation.messages ?? [];
  }

  /** إضافة رسالة إلى محادثة. */
  async addMessage(conversationId: string, role: string, content: MessageContent) {
    const { message } = await apiRequest<{ message: ApiMessage }>(
      `/api/conversations/${conversationId}/messages`,
      { method: "POST", body: { role, content } }
    );
    return message;
  }

  /** تحديث عنوان محادثة (PATCH مقيّد بملكية التوكن على الخادم). */
  async updateTitle(conversationId: string, title: string) {
    const { conversation } = await apiRequest<ConversationEnvelope>(
      `/api/conversations/${conversationId}`,
      { method: "PATCH", body: { title } }
    );
    return conversation;
  }

  /** قائمة محادثات المستخدم الحالي، الأحدث أولاً. */
  async list(limit = 50) {
    const { conversations } = await apiRequest<ConversationsEnvelope>(
      "/api/conversations",
      { query: { limit } }
    );
    return conversations;
  }

  /** حذف محادثة — الخادم يتحقق من الملكية من التوكن لا من وسيط مُرسل. */
  async deleteConversation(conversationId: string) {
    await apiRequest<{ deleted: number }>(`/api/conversations/${conversationId}`, {
      method: "DELETE",
    });
  }

  /**
   * تحويل الرسائل المخزّنة إلى `ModelMessage[]` يفهمها مزوّد النموذج.
   *
   * نُفوّض إلى `toModelMessages()` (المشتركة مع مسار
   * `conversationService.formatForModel()` في الخادم) كي يتفق الجانبان على
   * طريقة تسلسل السجل. الأدوار غير المعروفة (مثل `tool`) تُستبعد هناك بدل
   * أن تتحول إلى `ModelMessage` غير صالحة هنا.
   */
  formatMessagesForAI(
    messages: Array<{ role: string; content: string | MessageContent }>
  ): ModelMessage[] {
    return toModelMessages(messages);
  }
}

// نسخة واحدة مشتركة تُستورد في أوضاع الدردشة.
export const chatService = new ChatService();
