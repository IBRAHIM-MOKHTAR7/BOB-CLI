/**
 * خدمة المحادثات (Conversation Service)
 *
 * منطق الأعمال الخاص بالمحادثات.
 *
 * الخدمة تملك القواعد: العناوين الافتراضية، الملكية، ترميز المحتوى، وتجميع
 * الموجّه (prompt). المستودع يملك SQL. لم يعد الـ controllers/الـ routes
 * تتحدث إلى Prisma مباشرة، وهذا بالضبط ما جعل `index.ts` القديم غير قابل
 * للاختبار.
 *
 * فائدة الفصل: يمكن اختبار القواعد باستبدال المستودع، ويمكن تغيير قاعدة
 * البيانات دون لمس منطق الأعمال.
 */

// نوع رسائل النموذج من AI SDK (نوع فقط).
import type { ModelMessage } from "ai";
// أدوات ترميز المحتوى: تحويل للعرض، تحليل المخزّن، التسلسل، وبناء رسائل النموذج.
import {
  contentToText,
  parseStoredContent,
  serializeContent,
  toModelMessages,
  type MessageContent,
} from "../lib/message-content.js";
import { conversationRepository } from "../repositories/conversation.repository.js";
import type { ConversationWithMessages } from "../repositories/conversation.repository.js";

/**
 * شكل الرسالة كما تراها الطبقات العليا.
 * المحتوى مُحلّل إلى بنية `MessageContent` بدل نص خام، فالترميز مسؤولية
 * هذه الطبقة وحدها.
 */
export interface ConversationMessageView {
  id: string;
  role: string;
  content: MessageContent;
  createdAt: Date;
}

/**
 * شكل المحادثة كما تراه الطبقات العليا.
 * `messages` اختيارية لأن قائمة المحادثات قد لا تتضمن السجل الكامل.
 */
export interface ConversationView {
  id: string;
  title: string | null;
  mode: string;
  createdAt: Date;
  updatedAt: Date;
  messages?: ConversationMessageView[];
}

/**
 * الحد الأقصى لطول العنوان التلقائي.
 * 60 حرفًا يكفي لعرض سطر واحد في `BOB history` دون اقتطاع مربك.
 */
const TITLE_MAX_CHARS = 60;

/** قواعد الأعمال الخاصة بالمحادثات، مفصولة تمامًا عن SQL. */
export class ConversationService {
  /** ينشئ محادثة جديدة ويعيدها بصيغة العرض. */
  async create(
    userId: string,
    mode: string = "plan",
    title: string | null = null
  ): Promise<ConversationView> {
    const conversation = await conversationRepository.create(userId, mode, title);
    // لا نُضمّن الرسائل هنا: المحادثة جديدة ولا رسائل لها بعد.
    return this.toView(conversation);
  }

  /** محادثة موجودة يملكها المستخدم، أو محادثة جديدة تمامًا. */
  async getOrCreate(
    userId: string,
    conversationId: string | null = null,
    mode: string = "plan"
  ): Promise<ConversationView> {
    if (conversationId) {
      // البحث مقيّد بالملكية؛ معرّف مستخدم آخر يُعامل كأنه غير موجود.
      const existing = await conversationRepository.findOwnedWithMessages(conversationId, userId);
      if (existing) return this.toView(existing, { includeMessages: true });
    }
    // لم يوجد معرّف صالح → ننشئ محادثة جديدة بدل إفشال جلسة الدردشة.
    return this.create(userId, mode);
  }

  /** محادثات المستخدم الأخيرة؛ `limit` يأتي متحققًا منه من طبقة HTTP. */
  async list(userId: string, limit = 50): Promise<ConversationView[]> {
    const conversations = await conversationRepository.listOwned(userId, limit);
    return conversations.map((conversation) =>
      this.toView(conversation, { includeMessages: true })
    );
  }

  /**
   * محادثة واحدة مع رسائلها.
   * تُعيد null عندما لا تكون المحادثة مملوكة للمستخدم (أو غير موجودة)؛
   * طبقة HTTP هي التي تحوّل null إلى 404.
   */
  async getWithMessages(
    conversationId: string,
    userId: string
  ): Promise<ConversationView | null> {
    const conversation = await conversationRepository.findOwnedWithMessages(conversationId, userId);
    return conversation ? this.toView(conversation, { includeMessages: true }) : null;
  }

  /**
   * يضيف رسالة إلى محادثة.
   * الملكية مسؤولية المستدعي (المتحكّم يتحقق منها قبل الاستدعاء).
   * `autoTitle` يجعل أول رسالة للمستخدم تُسمّي المحادثة تلقائيًا.
   */
  async addMessage(
    conversationId: string,
    role: string,
    content: MessageContent,
    options: { autoTitle?: boolean } = {}
  ): Promise<ConversationMessageView> {
    // نُسلسل أولًا كي نخزّن صيغة واحدة ثابتة (نص عادي أو JSON نصي).
    const stored = serializeContent(content);
    const message = await conversationRepository.appendMessage(conversationId, role, stored);

    // التسمية التلقائية من رسائل المستخدم فقط؛ رسائل المساعد ليست عناوين جيدة.
    if (options.autoTitle && role === "user") {
      await this.maybeAutoTitle(conversationId, stored);
    }

    return this.toMessageView(message);
  }

  /** رسائل محادثة كاملة مرتبة زمنيًا (الأقدم أولًا). */
  async getMessages(conversationId: string): Promise<ConversationMessageView[]> {
    const messages = await conversationRepository.listMessages(conversationId);
    return messages.map((message) => this.toMessageView(message));
  }

  /** تُعيد false عندما لا يطابق شيء (محادثة مفقودة أو غير مملوكة للمستخدم). */
  async delete(conversationId: string, userId: string): Promise<boolean> {
    const deleted = await conversationRepository.deleteOwned(conversationId, userId);
    return deleted > 0;
  }

  /**
   * إعادة تسمية غير مقيّدة بالملكية.
   * للاستخدام الداخلي بعد التحقق المسبق؛ لا تُستدعى بمعرّف من مستخدم خارجي.
   */
  async rename(conversationId: string, title: string): Promise<void> {
    await conversationRepository.updateTitle(conversationId, title);
  }

  /** إعادة تسمية مع فحص الملكية؛ false عندما لا تكون المحادثة للمستخدم. */
  async renameOwned(conversationId: string, userId: string, title: string): Promise<boolean> {
    const updated = await conversationRepository.updateTitleOwned(conversationId, userId, title);
    return updated > 0;
  }

  /** السجل المخزّن → رسائل AI SDK (مع معالجة آمنة لدورَي system وtool). */
  formatForModel(messages: ConversationMessageView[]): ModelMessage[] {
    // الدالة المشتركة تتولى تجاهل الأدوار غير المدعومة بدل توليد رسائل غير صالحة.
    return toModelMessages(messages);
  }

  /**
   * يُسمّي المحادثة بناءً على أول رسالة مستخدم، كي يعرض `BOB history`
   * شيئًا ذا معنى بدل "New plan conversation".
   *
   * الحماية `count !== 1` ضرورية: بدونها كانت كل رسالة لاحقة ستعيد تسمية
   * المحادثة وتطمس العنوان الذي اختاره المستخدم أو وُلّد سابقًا.
   */
  private async maybeAutoTitle(conversationId: string, firstUserText: string): Promise<void> {
    const count = await conversationRepository.countMessages(conversationId);
    if (count !== 1) return;

    // نحوّل المحتوى إلى نص، ثم نضغط المسافات ونقصّ الأطراف، ثم نحدّ الطول.
    // الضغط يمنع عنوانًا متعدد الأسطر يكسر عرض السجل.
    const title = contentToText(parseStoredContent(firstUserText))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, TITLE_MAX_CHARS);
    // رسالة فارغة (صور فقط أو محتوى غير نصي) لا تصلح عنوانًا؛ نُبقي الافتراضي.
    if (title.length === 0) return;

    await conversationRepository.updateTitle(conversationId, title);
  }

  /**
   * يحوّل صف رسالة من قاعدة البيانات إلى شكل العرض.
   * `parseStoredContent` تعكس `serializeContent`، فتعيد النص أو بنية JSON
   * بحسب ما خُزّن فعلًا.
   */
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

  /**
   * يحوّل صف محادثة إلى شكل العرض.
   * `includeMessages` اختياري لأن بعض المسارات (مثل الإنشاء) لا تحتاج السجل،
   * وتضمينه هناك يعني استعلامًا إضافيًا بلا فائدة.
   */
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
      // `?? []` يحمي من صفوف لم تُحمّل معها الرسائل (حسب الاستعلام).
      view.messages = (conversation.messages ?? []).map((message) => this.toMessageView(message));
    }

    return view;
  }
}

// نسخة واحدة مشتركة تُستورد في المتحكّمات وخدمة الدردشة.
export const conversationService = new ConversationService();
