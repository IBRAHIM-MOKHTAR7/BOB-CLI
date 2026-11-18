/**
 * ترويسات الأمان (Security Headers)
 *
 * ترويسات أساسية تُضاف إلى كل استجابة.
 *
 * لماذا؟ لأن الـ API لم يكن يرسل أيًا منها، فكانت المتصفحات تستخدم
 * إعداداتها المتسامحة افتراضيًا: يمكن تأطير (frame) الاستجابات للاستيلاء على
 * صفحة الإعدادات (clickjacking)، وتخمين نوع MIME مختلف عن الحقيقي (sniffing)،
 * وتخزين الاستجابات في وسطاء مشتركين (caching).
 */

// أنواع Express فقط.
import type { NextFunction, Request, Response } from "express";
// isProduction يحدد ما إذا كان آمَن لإرسال HSTS (لا يجب إرساله على HTTP محلي).
import { env } from "../../lib/env.js";

/** يضيف الترويسات قبل تمرير الطلب إلى بقية السلسلة. */
export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  // يمنع المتصفح من تخمين نوع المحتوى، فلا يُنفّذ ملفًا كسكربت مثلًا.
  res.setHeader("X-Content-Type-Options", "nosniff");
  // يمنع تأطير الاستجابة في iframe — حماية من clickjacking.
  res.setHeader("X-Frame-Options", "DENY");
  // لا نُسرّب عنوان الصفحة الكامل إلى المواقع الخارجية عبر Referer.
  res.setHeader("Referrer-Policy", "no-referrer");
  // يعزل نافذة المتصفح عن أي نافذة أخرى (حماية من هجمات window.opener).
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  // يقيّد تحميل الموارد عبر الأصول المختلفة إلى نفس الموقع.
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");
  // نُعطّل الأجهزة الحساسة التي لا يحتاجها الـ API.
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");

  // استجابات الـ API قد تحمل بيانات جلسة، فلا يجوز تخزينها في أي وسيط.
  // `no-store` يمنع التخزين، و`Pragma` احتياط لوسطاء قديمة (HTTP/1.0).
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
  }

  // HSTS يُجبر المتصفح على HTTPS لمدة سنة، لكنه خطر على بيئة محلية بلا TLS.
  if (env.isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  next();
}
