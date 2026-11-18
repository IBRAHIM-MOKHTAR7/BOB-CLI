/**
 * قراءة إعدادات البيئة والتحقق منها مرة واحدة عند إقلاع السيرفر، ثم تصديرها
 * ككائن مُنمَّط (typed).
 *
 * الدور في المشروع: كل الوحدات الأخرى تقرأ الإعدادات من هنا بدلاً من لمس
 * `process.env` مباشرةً؛ هذا يجعل مصدر الحقيقة واحداً وقابلاً للاختبار.
 *
 * لماذا هو مهم: سابقاً كان السيرفر يقرأ `process.env.X || "fallback"` في كل
 * موضع استدعاء، فكان غياب سرّ ما يظهر فقط كفشل غامض عميق داخل طلب. الآن تُقرأ
 * القيم وتُفحص عند الإقلاع، فتظهر كل مشاكل الإعداد دفعة واحدة قبل قبول أي طلب.
 * كما أن التحقق يمنع تشغيل الإنتاج بأسرار افتراضية أو ناقصة.
 */

// تحميل ملف .env قبل قراءة أي متغير؛ يجب أن يبقى أول استيراد في الملف.
import "dotenv/config";

/** أوضاع التشغيل الثلاثة التي يتعامل معها السيرفر. */
export type NodeEnv = "development" | "test" | "production";

/** كائن الإعدادات النهائي بعد القراءة والتطبيع والتحقق. */
export interface AppEnv {
  nodeEnv: NodeEnv;
  isProduction: boolean;
  port: number;
  /** أصل تطبيق الويب المسموح به في CORS (ويُستخدم أيضاً في توجيهات device flow). */
  clientAppUrl: string;
  /** كل أصل يُسمح له بإرسال طلبات مُصادَقة (credentials) إلى هذا الـ API. */
  trustedOrigins: string[];
  databaseUrl: string;
  betterAuthSecret: string;
  betterAuthUrl: string;
  githubClientId: string;
  githubClientSecret: string;
  /** أصول إضافية مفصولة بفواصل، تُدمج مع trustedOrigins عند بناء CORS. */
  allowedOrigins: string[];
}

// قيم افتراضية لتطوير محلي مريح؛ الإنتاج يفرض قيماً صريحة في `validate`.
const DEFAULT_PORT = 3005;
const DEFAULT_CLIENT_APP_URL = "http://localhost:3000";
const DEFAULT_AUTH_URL = "http://localhost:3005";

/** يقرأ NODE_ENV ويطبّعه، ويحصر القيم المعروفة في ثلاثة أوضاع فقط. */
function readNodeEnv(): NodeEnv {
  const value = (process.env.NODE_ENV || "development").toLowerCase();
  // أي قيمة غير معروفة تُعامَل كتطوير بدل الانهيار: كثير من الأدوات تضبط
  // NODE_ENV بقيم مخصصة، ورفضها يمنع تشغيل السيرفر بلا داعٍ.
  if (value === "production" || value === "test") return value;
  return "development";
}

/** يقرأ المنفذ من PORT أو port ويتحقق أنه عدد صحيح ضمن نطاق TCP الصالح. */
function readPort(): number {
  // بعض منصات الاستضافة تحقن الاسم الصغير `port` بدلاً من `PORT`؛ ندعم
  // الاثنين مع تفضيل الأول لأنه الأكثر تحديداً.
  const raw = process.env["port"] ?? process.env.PORT;
  if (!raw) return DEFAULT_PORT;
  const parsed = Number.parseInt(raw, 10);
  // نرفض القيم غير الصحيحة بدل تمريرها إلى `listen` حيث يفشل الخطأ لاحقاً
  // برسالة أقل وضوحاً (أو يُختار منفذ عشوائي في بعض البيئات).
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65_535) {
    throw new Error(`Invalid port "${raw}" — expected a number between 1 and 65535`);
  }
  return parsed;
}

/** يقرأ رابطاً من البيئة، يتحقق من صحته، ويعيد أصله (origin) فقط. */
function readUrl(name: string, fallback: string, nodeEnv: NodeEnv): string {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  try {
    const url = new URL(raw);
    // تحذير فقط وليس خطأ: بعض عمليات النشر المحلية المشروعة تستخدم http،
    // لكن أي رابط عام غير مشفّر يعرّض الكوكيز والرموز للاعتراض.
    if (nodeEnv === "production" && url.protocol !== "https:" && url.hostname !== "localhost") {
      console.warn(`[env] ${name} should use https in production (got ${url.protocol})`);
    }
    // نعيد الأصل فقط (scheme + host + port) لأن CORS يقارن بالأصل، وأي مسار
    // أو شرطة أخيرة في القيمة كان سيسبب عدم تطابق صامت.
    return url.origin;
  } catch {
    throw new Error(`[env] ${name} is not a valid URL: "${raw}"`);
  }
}

/** يجمع كل مشاكل الإعداد قبل الانهيار، كي يُظهر تشغيل واحد كل المشاكل دفعةً واحدة. */
function validate(env: AppEnv): void {
  const problems: string[] = [];

  if (env.isProduction) {
    // في الإنتاج لا توجد بدائل آمنة: كل سرّ ناقص يعني إما تعطّل الخدمة أو
    // انكشافها، لذا تُجمَع المشاكل وتُرفض كلها معاً.
    if (!env.databaseUrl) problems.push("DATABASE_URL is required in production");
    if (!env.betterAuthSecret) problems.push("BETTER_AUTH_SECRET is required in production");
    if (env.betterAuthSecret && env.betterAuthSecret.length < 32) {
      // 32 حرفاً هو الحد الأدنى المعقول لعشوائية سر توقيع قوي.
      problems.push("BETTER_AUTH_SECRET must be at least 32 characters (openssl rand -base64 32)");
    }
    if (env.betterAuthSecret.includes("replace-me")) {
      // نسخ .env.example كما هو شائع؛ كشف هذه القيمة يعني تزوير جلسات بسهولة.
      problems.push("BETTER_AUTH_SECRET is still the placeholder value from .env.example");
    }
    if (!env.githubClientId || !env.githubClientSecret) {
      problems.push("GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET are required (CLI login uses GitHub)");
    }
  } else {
    // في التطوير نكتفي بالتحذير كي لا يتعطل العمل المحلي، لكن التحذير يبقى
    // ظاهراً لأن الاعتماد على السر التطويري في بيئة مشتركة خطر حقيقي.
    if (!env.betterAuthSecret) {
      console.warn("[env] BETTER_AUTH_SECRET is unset — using an insecure development secret");
    }
    if (!env.databaseUrl) {
      console.warn("[env] DATABASE_URL is unset — database-backed routes will fail");
    }
  }

  if (problems.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n  - ${problems.join("\n  - ")}\n` +
        "See server/.env.example for the expected variables."
    );
  }
}

/** يبني كائن الإعدادات كاملاً من البيئة ثم يتحقق منه قبل إعادته. */
function loadEnv(): AppEnv {
  const nodeEnv = readNodeEnv();
  // نطبّع الروابط إلى أصلها فقط كي تتطابق مقارنات CORS حرفياً.
  const clientAppUrl = readUrl("CLIENT_APP_URL", DEFAULT_CLIENT_APP_URL, nodeEnv);
  const betterAuthUrl = readUrl("BETTER_AUTH_URL", DEFAULT_AUTH_URL, nodeEnv);

  // قائمة إضافية اختيارية للأصول (بيئات معاينة، نطاقات فرعية...)؛ نزيل
  // المسافات ونتجاهل العناصر الفارغة الناتجة عن فواصل زائدة.
  const extraOrigins = (process.env["EXTRA_TRUSTED_ORIGINS"] ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const appEnv: AppEnv = {
    nodeEnv,
    isProduction: nodeEnv === "production",
    port: readPort(),
    clientAppUrl,
    // أصل تطبيق الويب موثوق دائماً، ثم تُضاف الأصول الإضافية.
    trustedOrigins: [clientAppUrl, ...extraOrigins],
    // القيم النصية تُقصّ وتُترك فارغة عند غيابها؛ `validate` يقرر خطورة الغياب
    // حسب البيئة بدلاً من إخفائه بقيمة افتراضية.
    databaseUrl: process.env["DATABASE_URL"]?.trim() ?? "",
    betterAuthSecret: process.env["BETTER_AUTH_SECRET"]?.trim() ?? "",
    betterAuthUrl,
    githubClientId: process.env["GITHUB_CLIENT_ID"]?.trim() ?? "",
    githubClientSecret: process.env["GITHUB_CLIENT_SECRET"]?.trim() ?? "",
    // قائمة السماح الإضافية المنفصلة عن trustedOrigins (تُستخدم في CORS فقط).
    allowedOrigins: (process.env["ALLOWED_ORIGINS"] ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  };

  // التحقق قبل التصدير: أي وحدة تستورد `env` تفترض أنه صالح بالفعل.
  validate(appEnv);
  return appEnv;
}

// التقييم يتم مرة واحدة عند أول استيراد (eager): فشل الإعداد يوقف العملية
// مبكراً، وهذه هي النقطة الوحيدة التي تقرأ فيها معظم الإعدادات من البيئة.
export const env: AppEnv = loadEnv();

/** مادة السر الخاصة بـ better-auth؛ التطوير يستخدم بديلاً محلياً واضح التسمية. */
export function betterAuthSecret(): string {
  return env.betterAuthSecret || "bob-cli-development-secret-do-not-use-in-production";
}