/**
 * مستودع المحادثات (Conversation Repository)
 *
 * طبقة الوصول إلى البيانات للمحادثات والرسائل.
 *
 * المبدأ الأساسي: كل استعلام يخص مستخدمًا مقيّد بـ `userId`، فلا يستطيع
 * مستدعٍ قراءة أو تعديل سجل مستخدم آخر حتى لو عرف المعرّف. فحص الملكية يعيش
 * هنا في مكان واحد بدل إعادة تنفيذه في كل معالج مسار، ما يقلّل احتمال نسيانه.
 */

// أنواع Prisma المولّدة فقط — لا نستورد أي شيء وقت التشغيل منها.
import type { Conversation, Message } from "@prisma/client";
// نسخة Prisma المشتركة (singleton) مع pool اتصالات واحد.
import prisma from "../lib/db.js";

/**
 * نوع مركّب يمثل محادثة مع رسائلها.
 * استخدام `include` في استعلام واحد أفضل من استعلامين متتاليين، ويقلّل N+1.
 */
export interface ConversationWithMessages extends Conversation {
  messages: Message[];
}

/** عمليات قاعدة البيانات الخاصة بالمحادثة والرسالة. */
export class ConversationRepository {
  /**
   * ينشئ محادثة جديدة للمستخدم.
   * إذا لم يُمرّر عنوان، نولّد عنوانًا وصفيًا يعتمد على الوضع (mode) كي
   * تظهر المحادثة في السجل بشيء مفهوم بدل قيمة فارغة.
   */
  async create(userId: string, mode: string, title: string | null): Promise<Conversation> {
    return prisma.conversation.create({
      data: { userId, mode, title: title ?? `New ${mode} conversation` },
    });
  }

  /** محادثة يملكها `userId` مع كامل سجل الرسائل مرتبًا من الأقدم إلى الأحدث. */
  async findOwnedWithMessages(
    conversationId: string,
    userId: string
  ): Promise<ConversationWithMessages | null> {
    // findFirst مع شرط userId هو جوهر الحماية: محادثة الغير تُعيد null،
    // ولا نفرّق في الاستجابة بين "غير موجودة" و"ليست لك" كي لا نكشف وجودها.
    return prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      // الترتيب الزمني التصاعدي ضروري لبناء سياق النموذج بشكل صحيح.
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
  }

  /**
   * أحدث محادثات المستخدم مع أحدث رسالة فقط في كل محادثة (لمعاينة القائمة).
   *
   * لماذا رسالة واحدة؟ جلب كل الرسائل للقائمة يضخّم الاستجابة بلا فائدة؛
   * الواجهة تحتاج آخر رسالة فقط لعرض معاينة.
   */
  async listOwned(userId: string, limit: number): Promise<ConversationWithMessages[]> {
    return prisma.conversation.findMany({
      where: { userId },
      // الأحدث تعديلًا أولًا: هذا ما يتوقعه المستخدم في سجل المحادثات.
      orderBy: { updatedAt: "desc" },
      take: limit,
      include: { messages: { take: 1, orderBy: { createdAt: "desc" } } },
    });
  }

  /**
   * حذف محادثة مملوكة.
   * نستخدم deleteMany (لا delete) لأنه يسمح بشرط userId في نفس الاستعلام،
   * ويعيد `count = 0` عندما تكون المحادثة مفقودة أو مملوكة لشخص آخر.
   */
  async deleteOwned(conversationId: string, userId: string): Promise<number> {
    const result = await prisma.conversation.deleteMany({
      where: { id: conversationId, userId },
    });
    return result.count;
  }

  /**
   * تحديث العنوان دون فحص ملكية.
   * للاستخدام الداخلي فقط (مثل التسمية التلقائية) بعد أن يكون المتصل قد
   * تحقق من الملكية مسبقًا؛ لا يجوز استدعاؤه بمعرّف قادم من المستخدم مباشرة.
   */
  async updateTitle(conversationId: string, title: string): Promise<Conversation> {
    return prisma.conversation.update({
      where: { id: conversationId },
      data: { title },
    });
  }

  /**
   * إعادة تسمية مع فحص الملكية.
   *
   * يُعيد عدد الصفوف المحدّثة (0 تعني أن المحادثة غير موجودة أو ليست للمستخدم)،
   * وبذلك لا يحتاج المستدعي إلى استعلام إضافي للتصريح بالكتابة.
   */
  async updateTitleOwned(conversationId: string, userId: string, title: string): Promise<number> {
    const result = await prisma.conversation.updateMany({
      where: { id: conversationId, userId },
      data: { title },
    });
    return result.count;
  }

  /**
   * إضافة رسالة إلى محادثة.
   * `storedContent` هي الصيغة المخزّنة (نص عادي أو JSON نصي) التي أنتجتها
   * طبقة الخدمة؛ المستودع لا يعرف شيئًا عن ترميز المحتوى.
   * الملكية مفترض أنها تحققت قبل الاستدعاء.
   */
  async appendMessage(conversationId: string, role: string, storedContent: string): Promise<Message> {
    return prisma.message.create({
      data: { conversationId, role, content: storedContent },
    });
  }

  /** كل رسائل محادثة مرتبة تصاعديًا — الترتيب الذي يفهمه النموذج. */
  async listMessages(conversationId: string): Promise<Message[]> {
    return prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: "asc" },
    });
  }

  /** عدد الرسائل؛ تُستخدم لمعرفة ما إذا كانت الرسالة الحالية هي الأولى. */
  async countMessages(conversationId: string): Promise<number> {
    return prisma.message.count({ where: { conversationId } });
  }
}

// نسخة واحدة مشتركة (singleton) تُستورد في طبقة الخدمة.
export const conversationRepository = new ConversationRepository();
