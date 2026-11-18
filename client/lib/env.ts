/**
 * بيئة مُنمّطة ومتحقق منها لتطبيق Next.js في جهة العميل.
 *
 * قيم `process.env.NEXT_PUBLIC_…` قد تكون نصاً أو undefined اليوم، وقد تصبح
 * رقماً أو منطقياً أو كائناً غداً؛ قراءتها مباشرة في كل مكان تجعل التحقق
 * وقت التشغيل مستحيلاً. هذه الوحدة تتحقق من القيم مرة واحدة عند أول استيراد
 * وتعيد قيماً مُنمّطة، مع قيم افتراضية مناسبة للتطوير المحلي.
 */

// شكل متغيرات البيئة المتاحة للمكوّنات في المتصفح.
export interface ClientEnv {
  /** أصل (origin) تشغيل تطبيق الويب — يُستخدم لإعادة توجيه OAuth بعد الدخول. */
  appUrl: string;
  /** أصل (origin) خادم BOB API. */
  apiUrl: string;
}

// القيم الافتراضية للتطوير المحلي عندما لا تُضبط متغيرات البيئة.
const DEFAULT_APP_URL = "http://localhost:3000";
const DEFAULT_API_URL = "http://localhost:3005";

/**
 * قراءة متغير بيئة يمثل أصلاً (origin) والتحقق من صحته.
 * يعيد القيمة الافتراضية إن كان المتغير فارغاً، ويستخرج الأصل فقط من أي رابط
 * كامل (بحذف المسار والاستعلام)، ويرمي خطأً واضحاً إن كانت القيمة غير صالحة.
 */
function readOrigin(envVar: string, fallback: string): string {
  const raw = process.env[envVar]?.trim();
  if (!raw) return fallback;
  try {
    // التحقق من أنه رابط حقيقي؛ ثم إزالة جزء المسار كي نبقي الأصل فقط.
    const url = new URL(raw);
    return url.origin;
  } catch {
    throw new Error(
      `Invalid ${envVar}="${raw}" — must be an absolute URL like https://example.com`
    );
  }
}

// ذاكرة مؤقتة للنتيجة كي لا نعيد التحقق في كل استدعاء.
let cache: ClientEnv | null = null;

/** التحليل والتحقق مرة واحدة فقط؛ الاستدعاءات اللاحقة تعيد النتيجة المخزّنة. */
export function clientEnv(): ClientEnv {
  if (cache) return cache;
  cache = {
    appUrl: readOrigin("NEXT_PUBLIC_APP_URL", DEFAULT_APP_URL),
    apiUrl: readOrigin("NEXT_PUBLIC_AUTH_SERVER_URL", DEFAULT_API_URL),
  };
  return cache;
}

// خارج بيئة الإنتاج: نكشف أخطاء الإعداد مبكراً أثناء التطوير.
if (process.env.NODE_ENV !== "production") {
  // إظهار سوء الإعداد فوراً أثناء التطوير.
  try {
    clientEnv();
  } catch (error) {
    console.error(
      `[env] ${error instanceof Error ? error.message : String(error)}\n` +
        "Copy client/.env.example to .env.local and set the required variables."
    );
  }
}