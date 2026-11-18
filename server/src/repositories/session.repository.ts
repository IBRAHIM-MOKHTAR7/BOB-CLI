/**
 * مستودع الجلسات (Session Repository)
 *
 * وصول بيانات الجلسات لصفحة "الإعدادات" في الويب.
 *
 * قاعدة أمنية حاسمة: عمود `token` لا يُختار أبدًا. لو تسرّب من نقطة عرض
 * الجلسات لصار بإمكان أي قارئ انتحال جلسة عامل. لذلك نستخدم قائمة حقول
 * مسموحة (allowlist) بدل `select: *` أو إعادة الصف كاملًا.
 */

// نسخة Prisma المشتركة.
import prisma from "../lib/db.js";

/**
 * الشكل العام (public shape) للجلسة في واجهة الـ API.
 * لا يحتوي أي رمز أو بيانات اعتماد.
 */
export interface SessionSummary {
  id: string;
  /** عنوان IP الذي أُنشئت منه الجلسة؛ قد يكون null إذا لم يوفّره العميل. */
  ipAddress: string | null;
  /** وصف المتصفح/الجهاز؛ قد يكون null لنفس السبب. */
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
}

/**
 * الحقول الآمنة الوحيدة التي يجوز قراءتها.
 * `as const` يجعل الأنواع حرفية كي يتوافق الاختيار مع `SessionSummary` بدقة.
 */
const SAFE_SESSION_FIELDS = {
  id: true,
  ipAddress: true,
  userAgent: true,
  createdAt: true,
  expiresAt: true,
} as const;

/** عمليات قراءة/إبطال الجلسات. */
export class SessionRepository {
  /** كل جلسات المستخدم، الأحدث أولًا، مع استبعاد الرمز نهائيًا. */
  async listForUser(userId: string): Promise<SessionSummary[]> {
    return prisma.session.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      // allowlist صريحة: أي عمود جديد لا يُكشف تلقائيًا.
      select: SAFE_SESSION_FIELDS,
    });
  }

  /**
   * يتأكد أن الجلسة تخص المستدعي قبل السماح بإبطالها.
   * الشرط `userId` يمنع إبطال جلسات الآخرين عبر تخمين المعرّف (IDOR).
   */
  async findOwned(sessionId: string, userId: string): Promise<SessionSummary | null> {
    return prisma.session.findFirst({
      where: { id: sessionId, userId },
      select: SAFE_SESSION_FIELDS,
    });
  }

  /**
   * يحذف الجلسة فعليًا (إبطال فوري).
   * لا نفحص الملكية هنا لأن المستدعي استدعى `findOwned` أولًا؛ وإبقاء
   * العملية بسيطة يمنع ازدواج الفحص في مكانين قد يتباعدان لاحقًا.
   */
  async revoke(sessionId: string): Promise<void> {
    await prisma.session.delete({ where: { id: sessionId } });
  }
}

// نسخة واحدة مشتركة تُستورد في المتحكّم.
export const sessionRepository = new SessionRepository();
