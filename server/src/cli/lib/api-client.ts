/**
 * عميل HTTP الموحّد لكل نداءات CLI → API.
 *
 * أهمية الملف: قبل وجوده كان كل أمر يستدعي `fetch` بنفسه، بعنوان أساس
 * وترويسات ومعالجة أخطاء مختلفة (أو غائبة) — وهذا ما جعل `chat-with-ai.ts`
 * يثبّت `http://localhost:3000` وتظهر أعطال الشبكة كـ `undefined` بدل رسالة
 * مفهومة. توحيد الطبقة هنا يعني: عنوان واحد، مصادقة واحدة، وأخطاء قابلة للفهم
 * في كل الأوامر، مع إمكانية تغيير السلوك مستقبلاً من مكان واحد.
 */

// دوال الجلسة من login هي مصدر الحقيقة الوحيد لصلاحية التوكن
import { getStoredToken, isTokenExpired, type StoredToken } from "../commands/auth/login.js";
// resolveServerUrl يقرأ إعداد المستخدم/متغيرات البيئة بنفس أولوية بقية الأوامر
import { resolveServerUrl } from "./user-config.js";

/**
 * خطأ موحّد يحمل رمز HTTP ورمزاً نصياً داخلياً.
 * السبب: المستدعي يحتاج أحياناً التمييز بين انتهاء الجلسة (401) وعطل الشبكة
 * (status=0) ليتصرف برمجياً، لا لمجرد طباعة نص.
 */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  /** يبني الخطأ مع رمز HTTP ورمز داخلي ورسالة جاهزة للعرض. */
  constructor(status: number, code: string, message: string) {
    super(message);
    // تثبيت الاسم صراحةً كي يظهر صحيحاً في السجلات حتى بعد التصغير/الوراثة
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }

  /** 401/403 تعني أن جلسة CLI لم تعد صالحة. */
  get isAuthError(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

/** خيارات مشتركة لكل طلب. */
export interface ApiClientOptions {
  /** عدد المللي ثانية قبل إلغاء الطلب. الافتراضي 15 ثانية. */
  timeoutMs?: number;
  /** تخطي إرفاق bearer token (يُستخدم لفحوصات غير المصادَق عليها). */
  anonymous?: boolean;
}

/** الشكل المتوقع لجسم خطأ الـ API؛ كل الحقول اختيارية لتفاوت الخوادم. */
interface ErrorEnvelope {
  error?: string;
  code?: string;
}

// 15 ثانية توازن بين بطء الشبكات وعدم تعليق CLI إلى الأبد
const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * عنوان الأساس المخزَّن مؤقتاً كي لا نقرأ ملف الإعداد في كل نداء.
 * null تعني "لم يُحسب بعد"؛ القيمة الفارغة string تعني "حُسب وكان فارغاً".
 */
let cachedServerUrl: string | null = null;

/**
 * تجاوز عنوان الأساس (تستخدمه أوامر الإعداد عند تغيير الخادم).
 * نزيل الشرطة المائلة الأخيرة كي لا تتكوّن مسارات مثل //api/me.
 */
export function setBaseUrl(url: string): void {
  cachedServerUrl = url.replace(/\/+$/, "");
}

/** إرجاع عنوان الأساس، مع حسابه مرة واحدة عند أول طلب. */
export async function getBaseUrl(): Promise<string> {
  if (cachedServerUrl) return cachedServerUrl;

  // نمرّر القيمة عبر متغير محلي كي يكون نوع الإرجاع string مهما كان نوع
  // ما يعيده resolveServerUrl، ونضمن عدم بقاء undefined في المسار.
  const resolved = ((await resolveServerUrl()) ?? "").replace(/\/+$/, "");
  cachedServerUrl = resolved;
  return resolved;
}

/**
 * قراءة توكن الجلسة والتحقق منه (مكان واحد لقاعدة انتهاء الصلاحية).
 * نرمي ApiRequestError برمز 401 بدل process.exit كي يستطيع المستدعي
 * التعامل مع الفشل (مثلاً عرض قائمة بديلة) بدل إنهاء العملية فجأة.
 */
export async function requireToken(): Promise<StoredToken> {
  const token = await getStoredToken();
  if (!token?.access_token) {
    throw new ApiRequestError(401, "UNAUTHORIZED", "Not signed in. Run 'BOB login' first.");
  }
  if (await isTokenExpired(token)) {
    throw new ApiRequestError(401, "UNAUTHORIZED", "Your session expired — run 'BOB login' again.");
  }
  return token;
}

/**
 * تحويل استجابة خطأ HTTP إلى ApiRequestError.
 * نحاول قراءة غلاف JSON القياسي `{ error, code }`، وإن فشل التحليل
 * (صفحة HTML من proxy أو 502 فارغة) نرجع إلى رمز الحالة وحده.
 */
async function readError(response: Response): Promise<ApiRequestError> {
  let envelope: ErrorEnvelope = {};
  try {
    envelope = (await response.json()) as ErrorEnvelope;
  } catch {
    // جسم خطأ غير JSON (HTML من proxy، 502 فارغة...) — نكتفي برمز الحالة.
  }
  return new ApiRequestError(
    response.status,
    envelope.code ?? "HTTP_ERROR",
    envelope.error ?? `Request failed (HTTP ${response.status})`
  );
}

/** خيارات طلب كاملة، تشمل الطريقة والجسم ومعاملات الاستعلام. */
export interface RequestOptions extends ApiClientOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** معاملات query string؛ القيم `undefined` تُتجاهل بدل طباعتها كنص. */
  query?: Record<string, string | number | undefined>;
}

/**
 * تنفيذ طلب JSON ضد الـ API.
 *
 * نتعامل مع كل طبقات الفشل هنا: بناء العنوان، إرفاق المصادقة، المهلة،
 * تحويل أخطاء الشبكة، قراءة جسم الخطأ، والتحقق من صحة JSON. بهذا يحصل
 * كل مستدعٍ على نتيجة واحدة الشكل أو استثناء واحد النوع.
 *
 * @throws {ApiRequestError} عند فشل HTTP أو انتهاء المهلة أو أخطاء الاتصال.
 */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const baseUrl = await getBaseUrl();
  // نضيف الشرطة إن غابت كي لا يلتصق المسار بعنوان الأساس مباشرة
  const url = new URL(`${baseUrl}${path.startsWith("/") ? path : `/${path}`}`);

  // تخطي القيم undefined مهم: وإلا ستتحول إلى النص "undefined"
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  // لا نرسل Content-Type مع طلب بلا جسم، تجنباً لرفض بعض الخوادم
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  if (!options.anonymous) {
    const token = await requireToken();
    headers.Authorization = `Bearer ${token.access_token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      // AbortSignal.timeout يحرر الاتصال المعلق بدل ترك CLI ينتظر بلا نهاية
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (error) {
    // نفرّق بين مهلة مقصودة وفشل اتصال لأن الإرشاد للمستخدم يختلف:
    // الأولى قد تعني خادماً بطيئاً، والثانية غالباً خادماً متوقفاً.
    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    throw new ApiRequestError(
      0,
      isTimeout ? "TIMEOUT" : "NETWORK",
      isTimeout
        ? `The server at ${baseUrl} did not respond in time.`
        : `Cannot reach the server at ${baseUrl}. Is it running?`
    );
  }

  // أي استجابة غير 2xx تُحوّل إلى خطأ موحّد قبل محاولة قراءة JSON
  if (!response.ok) throw await readError(response);
  // 204 No Content لا جسم لها؛ إرجاع undefined أفضل من محاولة json() تفشل
  if (response.status === 204) return undefined as T;

  try {
    return (await response.json()) as T;
  } catch {
    // استجابة 2xx لكن جسمها ليس JSON صالحاً — عقد API مكسور
    throw new ApiRequestError(
      response.status,
      "INVALID_RESPONSE",
      "The server returned a malformed JSON response."
    );
  }
}