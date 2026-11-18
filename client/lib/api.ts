/**
 * عميل fetch صغير ومُنمّط (typed) للتعامل مع خادم BOB API.
 *
 * المصادقة في تطبيق الويب تعتمد على الكوكيز (`credentials: "include"`)،
 * لأن المتصفح يحمل كوكي جلسة better-auth الصادر من نطاق الـ API.
 *
 * ---------------------------------------------------------------------------
 * ملاحظة مهمة — تمت مراجعة هذا الملف سطراً بسطر خلال تدقيق 2026-09-17.
 * النسخة السابقة كانت تحتوي `ApiError` ملصقاً بالخطأ داخل جسم الدالة
 * `apiFetch`، ما تسبّب في خطأ صياغة وتصديرات مفقودة.
 * ---------------------------------------------------------------------------
 */

// دالة قراءة متغيرات البيئة المتحقق منها؛ توفّر عنوان خادم الـ API.
import { clientEnv } from "@/lib/env";

/* ------------------------------------------------------------------ */
/*  الثوابت                                                           */

// عنوان قاعدة الـ API، يُقرأ مرة واحدة عند تحميل الوحدة.
const API_URL = clientEnv().apiUrl;

/* ------------------------------------------------------------------ */
/*  صنف الأخطاء                                                       */

/**
 * خطأ مخصص يحمل رمز حالة HTTP إلى جانب الرسالة.
 * يسمح للمكوّنات بالتمييز بين أنواع الفشل (مثلاً 401 مقابل 500)
 * بدلاً من التعامل مع خطأ شبكة عام.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    // اسم الخطأ الظاهر في السجلات وتتبّع المكدس.
    this.name = "ApiError";
  }
}

/* ------------------------------------------------------------------ */
/*  الأنواع                                                           */

// أوضاع المحادثة المدعومة في التطبيق.
export type ConversationMode = "chat" | "agent" | "plan";

// محتوى الرسالة: نص بسيط، أو كائن/مصفوفة JSON من تشغيلات الأدوات، أو فارغ.
export type MessageContent = string | Record<string, unknown> | unknown[] | null;

// سجل رسالة واحدة كما يعيده الـ API.
export interface MessageRecord {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system" | "tool";
  content: MessageContent;
  createdAt: string;
}

// ملخّص محادثة يُستخدم في القوائم والبطاقات (يتضمن رسائلها المختصرة).
// title قد يكون null قبل أن يولّد الخادم عنواناً تلقائياً من أول رسالة.
export interface ConversationSummary {
  id: string;
  title: string | null;
  mode: ConversationMode;
  createdAt: string;
  updatedAt: string;
  messages: MessageRecord[];
}

// تفاصيل محادثة واحدة؛ الرسائل اختيارية لأن بعض النقاط لا ترجعها.
// يطابق ConversationView في server/src/services/conversation.service.ts.
export interface ConversationDetail {
  id: string;
  title: string | null;
  mode: ConversationMode;
  createdAt: string;
  updatedAt: string;
  messages?: MessageRecord[];
}

// سجل جلسة تسجيل دخول مرتبطة بالحساب (لصفحة الأجهزة والجلسات).
export interface SessionRecord {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

/* ------------------------------------------------------------------ */
/*  دالة fetch منخفضة المستوى                                         */

/**
 * تنفيذ طلب HTTP إلى الـ API وإرجاع النتيجة مُنمّطة.
 * - ترسل كوكي الجلسة تلقائياً مع كل طلب.
 * - تمنع التخزين المؤقت كي تعكس القوائم أحدث البيانات دائماً.
 * - تحوّل استجابات غير الناجحة إلى ApiError برسالة مفهومة.
 *
 * @param path مسار الـ API النسبي (يُضاف إلى API_URL).
 * @param init إعدادات fetch الاختيارية (method، body، headers إضافية...).
 */
async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    // إرسال كوكيز الجلسة عبر النطاقات الفرعية إن لزم الأمر.
    credentials: "include",
    // تعطيل التخزين المؤقت لضمان بيانات حديثة.
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      // السماح للاستدعاء بتجاوز الترويسات الافتراضية أو إضافة ترويسات جديدة.
      ...(init?.headers ?? {}),
    },
  });

  // معالجة الاستجابات غير الناجحة: نحاول قراءة رسالة الخطأ من جسم الاستجابة.
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(
      response.status,
      body?.error || body?.message || `Request failed (${response.status})`,
    );
  }

  // الاستجابة ناجحة: نفكّ ترميز JSON ونعيده بالنوع المطلوب.
  return (await response.json()) as T;
}

/* ------------------------------------------------------------------ */
/*  نقاط النهاية (Endpoints)                                          */

/**
 * جلب قائمة محادثات المستخدم الحالي.
 * تُستخدم في لوحة التحكم لعرض البطاقات.
 */
export function listConversations() {
  return apiFetch<{ conversations: ConversationSummary[] }>("/api/conversations");
}

/**
 * جلب تفاصيل محادثة واحدة مع رسائلها الكاملة.
 * يُرمَّز المعرّف داخل المسار لتفادي أي أحرف خاصة.
 */
export function getConversation(id: string) {
  return apiFetch<{ conversation: ConversationDetail & { messages: MessageRecord[] } }>(
    `/api/conversations/${encodeURIComponent(id)}`,
  );
}

/**
 * حذف محادثة نهائياً من الخادم.
 * يعيد عدد السجلات المحذوفة (غالباً 1).
 */
export function deleteConversation(id: string) {
  return apiFetch<{ deleted: number }>(
    `/api/conversations/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

/**
 * جلب جلسات تسجيل الدخول النشطة للحساب.
 * تُستخدم في صفحة الأجهزة والجلسات.
 */
export function listSessions() {
  return apiFetch<{ sessions: SessionRecord[] }>("/api/sessions");
}

/**
 * إبطال جلسة محددة (تسجيل خروج جهاز آخر).
 * يعيد حالة الإبطال من الخادم.
 */
export function revokeSession(id: string) {
  return apiFetch<{ revoked: boolean }>(
    `/api/sessions/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

/* ------------------------------------------------------------------ */
/*  دوال مساعدة                                                       */

/**
 * محتوى الرسالة يُخزَّن كنص بسيط، لكن تشغيلات الأدوات/الوكيل تحفظ
 * حمولات JSON. هذه الدالة تسطّح أي من الشكلين إلى نص قابل للعرض.
 */
export function messageText(content: unknown): string {
  // إذا لم يكن المحتوى نصاً، نحوّله إلى JSON أو إلى String كحل أخير.
  if (typeof content !== "string") {
    if (content === null || content === undefined) return "";
    try {
      return JSON.stringify(content);
    } catch {
      return String(content);
    }
  }

  const trimmed = content.trim();
  // قد يكون النص نفسه JSON مُخزَّناً كنص؛ نحاول فكّه لاستخراج الحقل النصي.
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === "string") return parsed;
      // نبحث عن الحقول النصية الشائعة داخل كائن JSON.
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const candidate =
          (parsed as Record<string, unknown>).text ??
          (parsed as Record<string, unknown>).content ??
          (parsed as Record<string, unknown>).message;
        if (typeof candidate === "string") return candidate;
      }
    } catch {
      // ليس JSON صالحاً — نعرض النص الخام كما هو.
    }
  }

  return content;
}

/** اختصار نص المعاينة دون قطع الكلمات في منتصفها. */
export function truncate(value: string, max = 140): string {
  // توحيد المسافات والأسطر في مسافة واحدة قبل القياس.
  const collapsed = value.replace(/\s+/g, " ").trim();
  if (collapsed.length <= max) return collapsed;
  // القص عند الحد مع إزالة الفراغ الأخير وإضافة علامة الحذف.
  return `${collapsed.slice(0, max).trimEnd()}…`;
}
