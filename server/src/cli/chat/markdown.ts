/**
 * مُصيّر Markdown الموحّد لعرض إجابات النموذج في طرفية BOB.
 *
 * أهميته: يضمن أن كل الأوضاع تعرض العناوين والأكواد والقوائم بالشكل نفسه،
 * ويمنع تسجيل مُصيّر `marked` أكثر من مرة (الذي كان يسبب عرض الإجابة مرتين).
 */

// chalk لتلوين عناصر Markdown، وmarked لتحليل النص، وmarked-terminal لتحويله لطرفية.
import chalk from "chalk";
import { marked } from "marked";
import { markedTerminal } from "marked-terminal";

/**
 * مُصيّر Markdown (renderer) واحد ومُهيّأ لكل أوضاع CLI.
 *
 * لماذا هذا الملف موجود؟ في السابق كان `marked.use(...)` يُستدعى على مستوى
 * الوحدة (module scope) داخل *كل* ملف من ملفات المحادثة، فمجرد استيراد وضعين
 * (Plan وAgent مثلاً) كان يسجّل مُصيّر الطرفية مرتين، فتظهر كل إجابة مرتين.
 * الحل هنا هو تهيئة كسولة (lazy) تحدث مرة واحدة فقط لكل عملية Node.
 *
 * كل ما يخص العرض البصري لـ Markdown في الطرفية موجود هنا حتى لا تختلف الألوان
 * بين الأوضاع، وحتى لا يعتمد أي وضع على آثار جانبية حدثت في ملف آخر.
 */

/** راية تمنع تكرار تسجيل مُصيّر `marked` أكثر من مرة في نفس العملية. */
let configured = false;

/**
 * الشكل البنيوي الذي نتوقعه من `marked-terminal`.
 * نعرّفه بأنفسنا لأن حزمة `marked-terminal` لا تُصدّر أنواع TypeScript دقيقة
 * مع نسخة `marked` المستخدمة، والتحويل يبقى محصوراً في مكان واحد.
 */
interface MarkedTerminalFactory {
  (options: Record<string, unknown>): Parameters<typeof marked.use>[0];
}

/**
 * تهيئة ألوان مُصيّر الطرفية مرة واحدة فقط.
 * تُستدعى من `renderMarkdown` بدل التنفيذ على مستوى الوحدة، لأن التهيئة الكسولة
 * تضمن أن الاستيراد وحده لا يُغيّر حالة `marked` العالمية قبل الحاجة الفعلية.
 */
function configureRenderer(): void {
  if (configured) return;
  configured = true;

  // التحويل المقصود هنا: الدالة تأخذ خيارات الألوان وتُعيد امتداداً لـ marked.
  const factory = markedTerminal as unknown as MarkedTerminalFactory;
  marked.use(
    // لوحة ألوان موحّدة: الأزرق للمكوّنات البرمجية والروابط، والأخضر للعناوين،
    // والرمادي للاقتباسات. توحيدها هنا يمنع اختلاف شكل الإجابات بين الأوضاع.
    factory({
      code: chalk.cyan,
      blockquote: chalk.gray.italic,
      heading: chalk.green.bold,
      firstHeading: chalk.magenta.underline.bold,
      hr: chalk.reset,
      listitem: chalk.reset,
      list: chalk.reset,
      paragraph: chalk.reset,
      strong: chalk.bold,
      em: chalk.italic,
      codespan: chalk.yellow.bgBlack,
      del: chalk.dim.gray.strikethrough,
      link: chalk.blue.underline,
      href: chalk.blue.underline,
    })
  );
}

/**
 * تحويل نص Markdown إلى نص مُنسّق للطرفية (تُعيد string دائماً).
 *
 * نستخدم `async: false` لأن الطرفية تحتاج الناتج فوراً قبل الطباعة؛ الصيغة
 * غير المتزامنة من `marked` كانت ستُعيد Promise وتُسبب طباعة `[object Promise]`.
 * وإذا أعادت المكتبة نوعاً غير متوقع (تغيّر إصدار) نرجع النص الأصلي بدل الانهيار.
 */
export function renderMarkdown(text: string): string {
  if (!text) return "";
  configureRenderer();
  // الناتج قد يكون string أو Promise حسب الإعدادات؛ نتعامل معه كـ unknown أولاً.
  const rendered: unknown = marked.parse(text, { async: false });
  return typeof rendered === "string" ? rendered : text;
}