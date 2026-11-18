/**
 * سياق الجلسة المشترك: المصادقة وفتح المحادثة واستعادة تاريخها.
 *
 * أهميته: يوحّد التحقق من هوية المستخدم مع الخادم المهيّأ (بدل عنوان ثابت)،
 * ويُستخدم من كل الأوضاع، فيمنع اختلاف سلوك المصادقة بين Plan وAgent.
 */

// chalk لتلوين الرسائل، وboxen لرسم إطارات حول البانرات والمحتوى.
import chalk from "chalk";
import boxen from "boxen";
// yoctoSpinner يُظهر مؤشر تحميل أثناء عمليات الشبكة (التحقق، تحميل المحادثة).
import yoctoSpinner from "yocto-spinner";
// نفس نسخة chatService التي تستخدمها بقية الأوضاع (حالة واحدة للتطبيق).
import { chatService } from "./chat-session.js";
// عميل HTTP الموحّد: يحمل التوكن ويتحقق من صلاحيته ويستخدم عنوان الإعدادات.
import { apiRequest } from "../lib/api-client.js";
// عرض رسائل المحادثة السابقة بنفس تنسيق Markdown المستخدم في الإجابات الحية.
import { renderMarkdown } from "./markdown.js";
// أنواع الرسائل والمحادثة المشتركة مع ChatService.
import type { CliConversation, StoredMessage } from "./types.js";

/**
 * تمهيد المصادقة والمحادثة (bootstrap) المشترك بين كل أوضاع الدردشة.
 *
 * لماذا هذا الملف؟ النسخ القديمة داخل كل وضع كانت تختلف عن بعضها:
 * `chat-with-ai.ts` كان يستدعي `http://localhost:3000/api/me` بشكل ثابت، فكان
 * أي خادم مستضاف ذاتياً أو منفذ غير افتراضي يفشل في المصادقة رغم أن التوكن صالح.
 * بتجميع المنطق هنا أصبح هناك مسار واحد يقرأ عنوان الخادم من الإعدادات، ويستخدمه
 * كل وضع (Plan وAgent وغيرهما) بدل تكرار النسخ المتضاربة.
 */

/** المستخدم المصادَق عليه كما يعيده الخادم؛ الحقول اختيارية لأن /api/me قد يختصرها. */
export interface CliUser {
  /** المعرّف الذي تُربط به المحادثات على الخادم. */
  id: string;
  /** الاسم المعروض في رسالة الترحيب (قد يكون null). */
  name?: string | null;
  /** البريد الإلكتروني كبديل للاسم في الترحيب. */
  email?: string | null;
}

/** شكل استجابة /api/me المتوقعة: كائن مستخدم اختياري داخل الغلاف. */
interface MeResponse {
  user?: CliUser;
}

/**
 * التحقق من التوكن وهوية المستخدم عبر الخادم المهيّأ.
 *
 * نتحقق محلياً أولاً (وجود التوكن وانتهاء صلاحيته) لتجنّب طلب شبكة بلا فائدة،
 * ثم نؤكد الهوية مع الخادم لأن التوكن قد يكون أُبطل من جهة الخادم رغم صلاحيته
 * الزمنية. أي فشل هنا يُترجم إلى رسالة توجّه المستخدم إلى `BOB login`.
 */
export async function requireAuthenticatedUser(): Promise<CliUser> {
  // apiRequest يتولى عنوان الخادم من الإعدادات، وإرفاق bearer token،
  // والتحقق من وجوده وانتهاء صلاحيته — فشل أيٍّ منها يرمي ApiRequestError
  // برسالة توجّه المستخدم إلى `BOB login`.
  const spinner = yoctoSpinner({ text: "Authenticating..." }).start();

  try {
    const body = await apiRequest<MeResponse>("/api/me", { timeoutMs: 10_000 });

    // استجابة سليمة لكن بلا مستخدم تعني عقداً مختلفاً أو خطأ خادم؛ نرفضها بوضوح
    // بدل المتابعة بمعرّف undefined وربط المحادثات بمستخدم خاطئ.
    if (!body.user?.id) {
      spinner.error("Unexpected identity response");
      throw new Error("The server did not return a user. Run 'BOB login'.");
    }

    spinner.success(`Welcome back, ${body.user.name || body.user.email || "there"}!`);
    return body.user;
  } catch (error) {
    // لا نُظهر خطأ المؤشر مرتين إذا كان قد أُغلق في الفرع السابق.
    if (spinner.isSpinning) spinner.error("Could not reach the server");
    throw error;
  }
}

/** خيارات رأس المحادثة المعروض عند فتح جلسة موجودة أو جديدة. */
export interface ConversationHeaderOptions {
  /** عنوان الإطار (مثل "Plan Mode Session"). */
  title: string;
  /** لون حدود الإطار، يميّز بصرياً بين الأوضاع. */
  borderColor: string;
  /** أسماء الأدوات المفعلة لعرضها في الرأس. */
  activeTools: string[];
}

/**
 * عرض بانر المحادثة واستعادة تاريخها إن كانت موجودة.
 * تعيد المحادثة الموحّدة بعد تحويل الرسائل إلى الشكل الذي يفهمه CLI.
 */
export async function openConversation(
  conversationId: string | null,
  mode: string,
  header: ConversationHeaderOptions
): Promise<CliConversation> {
  const spinner = yoctoSpinner({ text: "Loading conversation..." }).start();

  // getOrCreateConversation تتعامل مع الحالتين: استئناف محادثة بمعرّف، أو
  // إنشاء محادثة جديدة للمستخدم في الوضع المطلوب عندما يكون المعرّف null.
  // هوية المستخدم تُشتق من توكن الجلسة على الخادم، لا تُمرَّر من الـ CLI.
  const rawConversation = await chatService.getOrCreateConversation(
    conversationId,
    mode
  );

  // تحويل ConversationView القادمة من الخادم إلى شكل StoredMessage المحلي:
  // المحتوى قد يصل ككائن/مصفوفة (رسائل مهيكلة) فنُسلسله إلى JSON لعرضه كنص،
  // لأن واجهة الطرفية لا تستطيع عرض كائنات مباشرة.
  const conversation = {
    ...rawConversation,
    // العنوان قد يكون null في المحادثات الجديدة قبل أول رسالة — نعطيه
    // بديلاً حتى لا يُطبع "null" في إطار الرأس.
    title: rawConversation.title ?? "Untitled",
    messages: rawConversation.messages?.map((m) => ({
      id: m.id,
      role: m.role,
      content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
      createdAt: m.createdAt,
    })),
  } as CliConversation;

  spinner.success("Conversation loaded");

  // سطر الأدوات: عند عدم اختيار أي أداة نوضح ذلك صراحةً بدل ترك السطر فارغاً،
  // حتى يعرف المستخدم سبب عدم قدرة النموذج على تنفيذ عمليات على الملفات.
  const toolsLine =
    header.activeTools.length > 0
      ? chalk.gray("Tools: ") + header.activeTools.join(", ")
      : chalk.gray("Tools: none");

  console.log(
    boxen(
      `${chalk.bold(conversation.title)}\n` +
      `${chalk.gray(`ID: ${conversation.id}`)}\n` +
      `${chalk.gray(`Mode: ${conversation.mode}`)}\n` +
      toolsLine,
      {
        padding: 1,
        margin: { top: 1, bottom: 1 },
        borderStyle: "round",
        borderColor: header.borderColor,
        title: header.title,
        titleAlignment: "center",
      }
    )
  );

  if (conversation.messages?.length) {
    // استعادة السياق بصرياً: المستخدم يرى ما قيل سابقاً قبل متابعة الحوار.
    console.log(chalk.yellow(`📜 Restored ${conversation.messages.length} message(s)\n`));
    renderHistory(conversation.messages);
  }

  return conversation;
}

/** طباعة الرسائل المخزّنة (محتوى المساعد يُعرض عبر مُصيّر Markdown). */
export function renderHistory(messages: StoredMessage[]): void {
  for (const message of messages) {
    // رسائل المستخدم نص خام: لا نُمرّرها على Markdown حتى لا تُفسّر رموزها.
    if (message.role === "user") {
      console.log(
        boxen(chalk.white(message.content), {
          padding: 1,
          margin: { left: 2, bottom: 1 },
          borderStyle: "round",
          borderColor: "blue",
          title: "👤 You",
          titleAlignment: "left",
        })
      );
      continue;
    }

    // ردود المساعد تخضع لـ Markdown لأن النموذج ينتج عناوين وقوائم وأكواداً.
    if (message.role === "assistant") {
      console.log(
        boxen(renderMarkdown(message.content), {
          padding: 1,
          margin: { left: 2, bottom: 1 },
          borderStyle: "round",
          borderColor: "green",
          title: "🤖 Assistant",
          titleAlignment: "left",
        })
      );
    }
    // أي دور آخر (system/tool) لا يُعرض: هذه رسائل داخلية لا تخص المستخدم.
  }
}

/** طباعة رسالة المستخدم الحالية في إطار أزرق موحّد قبل إرسالها للنموذج. */
export function printUserMessage(text: string, title = "👤 You"): void {
  console.log(
    boxen(chalk.white(text), {
      padding: 1,
      margin: { left: 2, top: 1, bottom: 1 },
      borderStyle: "round",
      borderColor: "blue",
      title,
      titleAlignment: "left",
    })
  );
}

// إعادة تصدير الخدمة حتى تستورد الأوضاع كلها نفس النسخة من هذا الملف.
export { chatService };