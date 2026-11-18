/**
 * متحكّم المحادثات (Conversation Controller)
 *
 * طبقة HTTP الخاصة بالمحادثات. المسؤوليات المحصورة هنا:
 *  - المصادقة عبر `getAuthContext` (التي يضمنها `requireAuth`).
 *  - التحقق من المدخلات عبر مخططات zod.
 *  - تحويل كائنات النطاق (domain objects) إلى صيغة النقل (wire format).
 *  - اختيار رموز الحالة (status codes) المناسبة.
 *
 * لا يوجد SQL هنا ولا قواعد أعمال؛ كل ذلك في `conversation.service` و
 * `conversation.repository`، ما يجعل هذه الطبقة قابلة للاختبار بمعزل عن قاعدة البيانات.
 *
 * ملاحظة صيغة النقل: يُعاد `content` كسلسلة مخزّنة كما هي (نص عادي أو JSON نصي)
 * تمامًا مثل نقاط النهاية قبل إعادة الهيكلة، كي يبقى عميل الويب والـ CLI يعملان
 * دون تغيير. التحويل إلى نص مسطّح يتم في `toWireMessage` فقط.
 */

// أنواع Express فقط.
import type { Request, Response } from "express";
// asyncHandler يغلّف المعالجات غير المتزامنة؛ ApiError يوحّد شكل أخطاء HTTP.
import { asyncHandler, ApiError } from "../../lib/api-error.js";
// contentToText يحوّل المحتوى المخزّن (نص أو JSON) إلى نص قابل للعرض.
import { contentToText } from "../../lib/message-content.js";
// دوال تحليل المدخلات: الجسم، معاملات المسار، والاستعلام — كلها تتحقق بـ zod.
import { parseBody, parseParams, parseQuery } from "../../lib/validation-helpers.js";
// مخططات التحقق المشتركة بين الطبقات.
import {
  addMessageSchema,
  createConversationSchema,
  idParamSchema,
  listConversationsQuerySchema,
  renameConversationSchema,
} from "../../lib/validators.js";
// الخدمة التي تملك قواعد الأعمال، وأنواع العرض التي تحوّلها هذه الطبقة للنقل.
import {
  conversationService,
  type ConversationMessageView,
  type ConversationView,
} from "../../services/conversation.service.js";
// يقرأ السياق الذي رفعه requireAuth؛ يرمي 401 إن غاب (حماية مضاعفة).
import { getAuthContext } from "../middleware/require-auth.js";

/**
 * تحويل رسالة من نموذج النطاق إلى صيغة الـ API.
 * نُعيد النص المسطّح فقط بدل بنية المحتوى الغنية، حفاظًا على توافق العملاء
 * القدامى الذين يتوقعون `content: string`.
 */
function toWireMessage(message: ConversationMessageView) {
  return {
    id: message.id,
    role: message.role,
    content: contentToText(message.content),
    createdAt: message.createdAt,
  };
}

/**
 * تحويل محادثة إلى صيغة الـ API.
 * نستخدم spread للحفاظ على كل الحقول، ثم نستبدل `messages` بالنسخة المحوّلة
 * فقط عند وجودها — قوائم المحادثات لا تتضمن سوى آخر رسالة (معاينة).
 */
function toWireConversation(conversation: ConversationView) {
  return {
    ...conversation,
    messages: conversation.messages?.map(toWireMessage),
  };
}

/** `GET /api/conversations` — قائمة محادثات المستخدم الحالي، الأحدث أولًا. */
export const listConversations = asyncHandler(async (req: Request, res: Response) => {
  // المستخدم يأتي من الجلسة فقط؛ لا نثق بأي معرّف مستخدم في الطلب.
  const { user } = getAuthContext(req);
  // الحد الأقصى للعدد يُتحقق منه هنا لمنع استعلامات ضخمة تُثقل قاعدة البيانات.
  const { limit } = parseQuery(listConversationsQuerySchema, req.query);

  const conversations = await conversationService.list(user.id, limit);
  res.json({ conversations: conversations.map(toWireConversation) });
});

/** `POST /api/conversations` — إنشاء محادثة جديدة. */
export const createConversation = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);
  // mode يحدد نوع الجلسة (chat/plan/agent) وtitle اختياري.
  const { mode, title } = parseBody(createConversationSchema, req.body);

  // نمرّر null بدل undefined كي يطبّق المستودع العنوان الافتراضي بوضوح.
  const conversation = await conversationService.create(user.id, mode, title ?? null);
  // 201 لأن موردًا جديدًا أُنشئ فعلًا.
  res.status(201).json({ conversation: toWireConversation(conversation) });
});

/** `GET /api/conversations/:id` — محادثة واحدة مع كامل رسائلها. */
export const getConversation = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);
  // التحقق من شكل المعرّف قبل الوصول إلى قاعدة البيانات (يمنع قيمًا عبثية).
  const { id } = parseParams(idParamSchema, req.params);

  // الاستعلام مقيّد بـ user.id؛ محادثة مستخدم آخر تُعيد null لا بياناته.
  const conversation = await conversationService.getWithMessages(id, user.id);
  if (!conversation) {
    // نرد 404 بدل 403 كي لا نكشف وجود المحادثة لدى مستخدم آخر.
    throw ApiError.notFound("Conversation not found");
  }

  res.json({ conversation: toWireConversation(conversation) });
});

/** `POST /api/conversations/:id/messages` — إضافة رسالة إلى محادثة. */
export const addMessage = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);
  const { id } = parseParams(idParamSchema, req.params);
  const { role, content } = parseBody(addMessageSchema, req.body);

  // فحص الملكية أولًا: بدون ذلك قد يكتب `addMessage` في محادثة مستخدم آخر
  // لمجرد معرفة معرّفها (IDOR). الاستعلام نفسه مقيّد بـ user.id.
  const conversation = await conversationService.getWithMessages(id, user.id);
  if (!conversation) {
    throw ApiError.notFound("Conversation not found");
  }

  // autoTitle يفعّل تسمية المحادثة تلقائيًا من أول رسالة للمستخدم،
  // لكن الخدمة نفسها تتحقق أن هذه أول رسالة قبل التعديل.
  const message = await conversationService.addMessage(conversation.id, role, content, {
    autoTitle: true,
  });
  res.status(201).json({ message: toWireMessage(message) });
});

/** `DELETE /api/conversations/:id` — حذف محادثة يملكها المستخدم. */
export const deleteConversation = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);
  const { id } = parseParams(idParamSchema, req.params);

  // الحذف عبر deleteMany المقيّد بـ userId: يعيد false إن لم تكن ملك المستخدم.
  const deleted = await conversationService.delete(id, user.id);
  if (!deleted) {
    throw ApiError.notFound("Conversation not found");
  }

  res.json({ deleted: 1 });
});

/**
 * `PATCH /api/conversations/:id` — تحديث عنوان المحادثة.
 * يستخدمه الـ CLI لإبقاء العنوان متزامنًا مع أول موجّه (prompt).
 */
export const renameConversation = asyncHandler(async (req: Request, res: Response) => {
  const { user } = getAuthContext(req);
  const { id } = parseParams(idParamSchema, req.params);
  const { title } = parseBody(renameConversationSchema, req.body);

  // إعادة تسمية مقيّدة بالملكية؛ false تعني أن المحادثة غير موجودة أو ليست له.
  const renamed = await conversationService.renameOwned(id, user.id, title);
  if (!renamed) {
    throw ApiError.notFound("Conversation not found");
  }

  // نُعيد المحادثة كاملة للعميل؛ وإذا حُذفت بين التحديث والقراءة (سباق نادر)
  // نبني شكلًا أدنى من البيانات المتوفرة بدل إرجاع null يربك العميل.
  const conversation = await conversationService.getWithMessages(id, user.id);
  res.json({ conversation: toWireConversation(conversation ?? { id, title, mode: "", createdAt: new Date(), updatedAt: new Date() }) });
});
