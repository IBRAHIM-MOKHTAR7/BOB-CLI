/**
 * محدّد معدل الطلبات (rate limiter) بنافذة ثابتة وفي الذاكرة.
 *
 * الدور في المشروع: يحمي السيرفر من الاستنزاف — سواء كان حملاً مقصوداً أو
 * حلقة إعادة محاولة في CLI — عبر ميزانية طلبات لكل متصل خلال نافذة زمنية.
 * يُستخدم في `app.ts` كميزانية عامة، وفي مسارات محددة عبر `enforceRateLimit`.
 *
 * لماذا هو مهم: الـ API كان بلا أي خنق سابقاً، فكان بإمكان عميل مُصادَق أن
 * يضرب `/api/conversations` بلا توقف ويستنزف مجموعة اتصالات Postgres. الحد
 * في نسخة واحدة يكفي نموذج النشر الحالي؛ عند التوسع أفقياً يجب استبدال
 * المخزن بـ Redis أو Postgres كي تتشارك النسخ العدّادات.
 */

// أنواع Express فقط لوصف الطلب والاستجابة في الحارس والدوال المساعدة.
import type { Request, Response } from "express";
// نرمي ApiError كي يتولى معالج الأخطاء العام تحويلها إلى استجابة 429 موحّدة.
import { ApiError } from "./api-error.js";

/** عدّاد نافذة واحدة: عدد الضربات ووقت انتهاء صلاحيتها. */
interface CounterWindow {
  count: number;
  resetAtMs: number;
}

/** نتيجة فحص واحدة: هل سُمح بالطلب، وكم بقي، ومتى تُعاد الحصة. */
export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
}

/** إعدادات الحصة: الحد وطول النافذة واسم الحزمة المستقل. */
export interface RateLimitOptions {
  /** الحد الأقصى للطلبات في النافذة. */
  limit: number;
  /** طول النافذة بالمللي ثانية. */
  windowMs: number;
  /** اسم الحزمة (bucket) — يفصل العدّادات بين مجموعات المسارات. */
  bucket?: string;
}

/**
 * تطبيق النافذة الثابتة: لكل مفتاح عدّاد يبدأ عند أول طلب وينتهي بعد
 * `windowMs`، ولا يُصفَّر إلا عند بداية نافذة جديدة.
 */
export class FixedWindowRateLimiter {
  // مفتاح الخريطة هو "bucket:key"؛ القيمة عدّاد ونهاية نافذته.
  private readonly windows = new Map<string, CounterWindow>();
  private lastSweepMs = Date.now();

  /**
   * يسجّل ضربة واحدة لـ `key` ويخبر إن كانت مسموحة.
   */
  check(key: string, options: RateLimitOptions): RateLimitResult {
    const now = Date.now();
    // ننظّف هنا بدل تشغيل مؤقّت مستقل: لا نريد مؤقّتاً حيّاً يمنع إغلاق
    // العملية، والمسح الفعلي يحدث مرة كل دقيقة فقط بفضل الفحص الداخلي.
    this.sweepExpired(now);

    // دمج اسم الحزمة في المفتاح يمنع تداخل عدّادات مسارات مختلفة للمستخدم نفسه.
    const bucketKey = `${options.bucket ?? "default"}:${key}`;
    const existing = this.windows.get(bucketKey);

    // أول طلب في النافذة، أو نافذة انتهت: نبدأ عدّاداً جديداً ونسمح فوراً.
    if (!existing || existing.resetAtMs <= now) {
      const resetAtMs = now + options.windowMs;
      this.windows.set(bucketKey, { count: 1, resetAtMs });
      return { allowed: true, limit: options.limit, remaining: options.limit - 1, resetAtMs };
    }

    // نزيد العدّاد حتى للطلبات المرفوضة كي يبقى `remaining` صفراً وتظل
    // المحاولات المتكررة محجوبة حتى نهاية النافذة نفسها.
    existing.count += 1;
    const remaining = Math.max(0, options.limit - existing.count);
    return {
      allowed: existing.count <= options.limit,
      limit: options.limit,
      remaining,
      resetAtMs: existing.resetAtMs,
    };
  }

  /** يحذف النوافذ المنتهية كي لا تنمو الخريطة بلا حدود. */
  private sweepExpired(now: number): void {
    // المسح الكامل مكلف نسبياً، لذا نؤجّله إلى مرة كل 60 ثانية؛ بينهما يكون
    // الفحص رخيصاً جداً (مقارنة زمنية واحدة).
    if (now - this.lastSweepMs < 60_000) return;
    this.lastSweepMs = now;
    for (const [key, window] of this.windows) {
      if (window.resetAtMs <= now) this.windows.delete(key);
    }
  }

  /** دالة مساعدة للاختبارات — تمسح كل العدّادات. */
  reset(): void {
    this.windows.clear();
  }
}

// نسخة واحدة مشتركة: العدّادات يجب أن تعيش عبر الطلبات، وإلا فقدت وظيفتها.
export const rateLimiter = new FixedWindowRateLimiter();

/** يُفضّل المستخدم المُصادَق؛ وإلا يعود إلى عنوان المقبس. */
export function rateLimitKey(req: Request): string {
  // المستخدم المُصادَق أدق لأن عنوان IP قد يتشاركه عدة مستخدمين خلف NAT،
  // كما أن الاعتماد على IP وحده يسمح لمستخدم واحد بتجاوز الحصة عبر بروكسيات.
  return req.auth?.user.id ?? req.ip ?? "anonymous";
}

/**
 * حارس Express: يرمي `ApiError` بحالة 429 (يتولاه وسيط الأخطاء العام) بمجرد
 * تجاوز المتصل لحد `options.limit`.
 */
export function enforceRateLimit(req: Request, options: RateLimitOptions): void {
  const result = rateLimiter.check(rateLimitKey(req), options);
  if (result.allowed) return;

  // Retry-After بالثواني (تقريب لأعلى) كي يعرف العميل متى يعيد المحاولة
  // بدلاً من الدخول في حلقة إعادة محاولة فورية تزيد الحظر سوءاً.
  const retryAfterSeconds = Math.max(1, Math.ceil((result.resetAtMs - Date.now()) / 1000));
  throw new ApiError(
    429,
    "TOO_MANY_REQUESTS",
    `Too many requests — retry in ${retryAfterSeconds}s`
  );
}

/** اختصار للمتحكّمات التي تريد النتيجة الخام (مثلاً لضبط الترويسات). */
export function applyRateLimitHeaders(res: Response, result: RateLimitResult): void {
  // القيم نصوص لأن ترويسات HTTP لا تقبل أرقاماً مباشرةً.
  res.setHeader("RateLimit-Limit", String(result.limit));
  res.setHeader("RateLimit-Remaining", String(result.remaining));
  // نرسل وقت إعادة الضبط كطابع زمني بالثواني (epoch) كما هو معتاد في هذا الترويسة.
  res.setHeader("RateLimit-Reset", String(Math.ceil(result.resetAtMs / 1000)));
}