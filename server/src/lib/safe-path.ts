/**
 * عزل مسارات الملفات (filesystem sandboxing) لكل ما يُسمح للذكاء الاصطناعي
 * بقراءته أو كتابته.
 *
 * الدور في المشروع: أدوات مثل `read_file` و`write_file` و`download_file`
 * تستقبل مسارات من النموذج (أي من نص قد يكون محقوناً). هذا الملف يحوّل
 * المسار المطلوب إلى مسار مطلق ثم يتحقق أنه يبقى داخل مجلد العمل.
 *
 * لماذا هو مهم: التنفيذ القديم كان يقارن بادئات نصية فقط، فكان مسار مصنوع
 * (رابط رمزي/junction يشير للخارج، أو NTFS alternate data stream، أو بايت
 * صفري) يستطيع الهروب من مجلد العمل وقراءة أو الكتابة في أي مكان. هنا
 * نتحقق من المسار المحلول فعلياً (realpath) ومن أقرب مكوّن موجود فيه.
 */

// نظام الملفات: لفحص الوجود وقراءة المسار الحقيقي (realpath) للروابط الرمزية.
import fs from "node:fs";
// أدوات المسارات: resolve/relative/dirname/basename لتحليل المسار بشكل محمول.
import path from "node:path";

/** خطأ رفض أمني لمسار غير مسموح؛ منفصل عن أخطاء نظام الملفات العادية. */
export class UnsafePathError extends Error {
  constructor(message: string) {
    super(message);
    // اسم صريح كي تستطيع طبقات الأدوات التمييز بينه وبين أخطاء نظام الملفات.
    this.name = "UnsafePathError";
  }
}

/** مسارات Windows غير حساسة لحالة الأحرف، لذا نقارنها بلا حساسية للحالة. */
function canonical(value: string): string {
  const resolved = path.resolve(value);
  // على Windows، `C:\Foo` و`c:\foo` مسار واحد فعلياً؛ بدون التوحيد قد
  // قد تنجح مقارنة خاطئة أو تفشل مقارنة صحيحة.
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

/** يعيد true عندما يكون `candidatePath` هو الجذر نفسه أو يقع تحته. */
export function isInsideDirectory(rootDir: string, candidatePath: string): boolean {
  // `path.relative` أنسب من مقارنة النصوص: يعالج الفواصل والمسارات النسبية
  // ويعيد "" للجذر نفسه، أو شيئاً يبدأ بـ ".." عند الخروج.
  const relative = path.relative(canonical(rootDir), canonical(candidatePath));
  if (relative === "") return true;
  // الفحص المزدوج: `..` يغطي الصعود النسبي، و`isAbsolute` يغطي اختلاف
  // أحرف محركات الأقراص على Windows (مثل C: مقابل D:).
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** يصعد حتى يجد مساراً موجوداً فعلاً (للملفات التي لم تُنشأ بعد). */
function deepestExistingAncestor(target: string): string {
  let current = target;
  // لا يمكن استدعاء realpath على ملف غير موجود؛ نتحقق من أقرب أب موجود
  // لأن الرابط الرمزي الخبيث قد يكون في أي مكوّن من المسار، لا في آخره فقط.
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    // وصلنا إلى جذر القرص (dirname لا يتغير) دون العثور على شيء موجود.
    if (parent === current) return current;
    current = parent;
  }
  return current;
}

/** خيارات فحص المسار؛ حالياً تتحكم فقط بالسماح بالجذر نفسه. */
export interface JailedPathOptions {
  /** السماح بمجلد العمل نفسه (مطلوب لـ `list_files`). */
  allowRoot?: boolean;
}

/**
 * يحوّل مساراً نسبياً مقدَّماً من المستخدم/النموذج إلى مسار مطلق، ويرفض أي
 * شيء يمسّ موقعاً خارج `rootDir`.
 *
 * يرفض: أي مسار (مطلق أو نسبي) يخرج عن الجذر، والتسلل بـ `..`، والبايتات
 * الصفرية، ومسارات NTFS البديلة (alternate data streams)، والروابط
 * الرمزية/الوصلات (junctions) التي يشير هدفها الحقيقي إلى خارج الجذر.
 *
 * @throws {UnsafePathError} عندما لا يكون المسار آمناً داخل `rootDir`.
 */
export function resolveJailedPath(
  rootDir: string,
  requested: string = ".",
  options: JailedPathOptions = {}
): string {
  // التحقق من النوع قبل أي عملية: قيمة غير نصية من JSON قد تُحوَّل إلى
  // "undefined" وتُفسَّر كاسم ملف صالح.
  if (typeof requested !== "string" || requested.trim().length === 0) {
    throw new UnsafePathError("A non-empty relative path string is required");
  }
  // البايت الصفري يقطع النص عند طبقات C أدناه، فقد يُخفي امتداداً أو مساراً
  // حقيقياً عن الفحوص اللاحقة (null-byte injection).
  if (requested.includes("\0")) {
    throw new UnsafePathError("Path contains a null byte");
  }

  const root = path.resolve(rootDir);
  // الجذر نفسه يجب أن يكون موجوداً؛ وإلا فإن realpath لاحقاً سيفشل برسالة
  // غامضة بدل رسالة واضحة عن مجلد العمل.
  if (!fs.existsSync(root)) {
    throw new UnsafePathError(`Working directory does not exist: ${root}`);
  }

  // `path.resolve` يمتص `..` ويحوّل النسبي إلى مطلق، لكنه لا يمنع الهروب
  // بحد ذاته — لذلك نفحص الناتج في السطر التالي.
  const target = path.resolve(root, requested);

  // خط الدفاع الأساسي: هل خرج المسار المحلول عن الجذر؟
  if (!isInsideDirectory(root, target)) {
    throw new UnsafePathError("Path escapes the working directory — not allowed");
  }

  // معظم العمليات تحتاج مساراً داخل الجذر، لكن `list_files` تحديداً يحتاج
  // الجذر نفسه؛ نرفضه افتراضياً لأنه قد يعني حذف/استبدال مجلد المشروع كله.
  if (!options.allowRoot && canonical(target) === canonical(root)) {
    throw new UnsafePathError("Refusing to operate on the working directory itself");
  }

  // "file.txt:secret" على Windows يشير إلى NTFS alternate data stream، وهو
  // مسار موازٍ لا يظهر في القوائم العادية ويمكن أن يخفي محتوى حساساً.
  if (process.platform === "win32" && path.basename(target).includes(":")) {
    throw new UnsafePathError("Windows alternate data streams are not allowed");
  }

  // نتبع الروابط الرمزية/الوصلات على أعمق مكوّن موجود ثم نعيد الفحص، لأن
  // مقارنة المسار النصي لا تكشف أن الملف الفعلي يقع خارج الجذر.
  const realRoot = fs.realpathSync(root);
  const realExisting = fs.realpathSync(deepestExistingAncestor(target));
  if (!isInsideDirectory(realRoot, realExisting)) {
    throw new UnsafePathError(
      "Path resolves outside the working directory (symlink escape) — not allowed"
    );
  }

  return target;
}

/**
 * مسارات لا يجوز للنموذج الكتابة إليها أبداً، حتى داخل مجلد العمل.
 *
 * السبب: أدوات `download_file` / `write_file` كانت تقبل أي مسار نسبي، فنموذج
 * تعرّض لحقن مطالبات (prompt injection) كان يستطيع استبدال `.env` (تسريب
 * أسرار)، أو زرع حمولة خبيثة في `node_modules`، أو إعادة كتابة hooks في
 * `.git` تُنفَّذ عند أول `git commit`.
 */
const FORBIDDEN_WRITE_SEGMENTS = new Set([".git", ".ssh", ".aws", ".gnupg", "node_modules"]);

// أسماء ملفات حساسة: أسرار بيئة، إعدادات مديري الحزم، مفاتيح SSH، وبيانات
// اعتماد. المقارنة تتم بأحرف صغيرة لاحقاً كي لا يفلت `.ENV` على Windows.
const FORBIDDEN_WRITE_BASENAMES = new Set([
  ".env",
  ".env.local",
  ".env.production",
  ".npmrc",
  ".yarnrc",
  ".netrc",
  ".gitconfig",
  ".bashrc",
  ".zshrc",
  ".profile",
  "id_rsa",
  "id_ed25519",
  "authorized_keys",
  "credentials",
]);

/** يعيد true عندما تكون الكتابة إلى هذا المسار قادرة على المساس بأسرار أو تنفيذ كود. */
export function isProtectedWriteTarget(absolutePath: string, rootDir: string): boolean {
  // نعمل بمسار نسبي إلى الجذر ثم نقسّمه، كي نفحص كل مكوّن وليس الاسم الأخير فقط.
  const relative = path.relative(path.resolve(rootDir), path.resolve(absolutePath));
  const segments = relative.split(/[\\/]+/).filter(Boolean);

  // أي مجلد محظور في أي مستوى (مثل `src/.git/config`) يمنع الكتابة كلها.
  if (segments.some((segment) => FORBIDDEN_WRITE_SEGMENTS.has(segment.toLowerCase()))) return true;

  const basename = (segments.at(-1) ?? "").toLowerCase();
  if (FORBIDDEN_WRITE_BASENAMES.has(basename)) return true;
  if (basename.startsWith(".env.")) return true; // .env.staging، .env.ci، إلخ
  // مفاتيح وشهادات: كتابتها تسمح بانتحال هوية الخدمات أو فك تشفير بياناتها.
  if (/\.(pem|key|p12|pfx|keystore|jks)$/.test(basename)) return true;
  if (/^\.git(hub)?-credentials/.test(basename)) return true;
  // ملفات Docker Compose/Dockerfile قد تنفّذ أوامر عند البناء أو التشغيل.
  if (basename.startsWith("docker-compose") || basename === "dockerfile") return true;

  return false;
}

/**
 * مثل {@link resolveJailedPath} لكن للكتابة: يرفض إضافةً إلى ذلك الأسرار
 * وداخل نظام التحكم بالإصدارات ومجلدات التبعيات.
 */
export function resolveWritablePath(rootDir: string, requested: string): string {
  // نعيد استخدام فحص العزل الأساسي أولاً (تسلل، روابط، بايت صفري...) ثم
  // نضيف طبقة سياسة الكتابة، حتى لا تتكرر قواعد الأمان في مكانين.
  const target = resolveJailedPath(rootDir, requested);
  if (isProtectedWriteTarget(target, rootDir)) {
    throw new UnsafePathError(
      "Refusing to write to a protected path (secrets, .git, node_modules or config files)"
    );
  }
  return target;
}