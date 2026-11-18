/**
 * أمر `BOB history` — استعراض المحادثات السابقة واستئنافها أو حذفها.
 *
 * أهمية الملف: الدردشة مع BOB تفقد سياقها عند إغلاق الطرفية، وهذا الأمر هو
 * الجسر الذي يسمح للمستخدم بالعودة إلى محادثة قديمة ومتابعتها في وضع Plan
 * أو Agent. كما أنه نقطة الإدارة الوحيدة لحذف المحادثات، لذا يجب أن يكون
 * التعامل مع الهوية والبيانات دقيقاً: العرض للقراءة فقط، والحذف بتأكيد صريح.
 */

// chalk للتلوين، وCommand لتعريف أمر commander
import chalk from "chalk";
import { Command } from "commander";
// yoctoSpinner لمؤشر تحميل خفيف، وboxen لرسم صندوق حول نص المحادثة
import yoctoSpinner from "yocto-spinner";
import boxen from "boxen";
// مكوّنات clack للاختيار والتأكيد؛ isCancel يميّز Ctrl+C عن قيمة حقيقية
import { select, confirm, isCancel, cancel } from "@clack/prompts";
// نعيد استخدام محركي الدردشة نفسيهما بدل تكرار منطق الجلسة والتبديل بين الأوضاع
import { startPlanChat } from "../../chat/chat-with-plan.js";
import { startAgentChat } from "../../chat/chat-with-ai-agent.js";
// المصادقة وعميل المحادثات يأتيان من session-context المشترك مع أوضاع الدردشة،
// لضمان سلوك موحّد والنداء على نفس الـ API الذي تستخدمه بقية الأوامر.
import { requireAuthenticatedUser, chatService } from "../../chat/session-context.js";
// منسّق التواريخ المشترك كي تتطابق صيغة العرض في كل الأوامر
import { formatStoredDate } from "../../lib/date-formatter.js";

// أيقونة لكل وضع دردشة؛ الخريطة تسمح بإضافة أوضاع جديدة دون شروط متفرقة،
// والأيقونة الافتراضية 💬 تحمي العرض من وضع غير معروف أو قديم.
const MODE_ICONS: Record<string, string> = { plan: "📋", agent: "🤖" };

/**
 * يعرض للمستخدم قائمة المحادثات السابقة مع إمكانية العرض/الاستئناف/الحذف.
 *
 * المصادقة تمر عبر `requireAuthenticatedUser()` المشتركة مع أوضاع الدردشة،
 * وبيانات المحادثات تأتي من `chatService` (عميل `/api/conversations`)
 * لا من الوصول المباشر لقاعدة البيانات. هذا يضمن أن الصلاحيات وقواعد الوصول
 * إلى البيانات هي نفسها في كل مكان.
 */

/**
 * إرجاع المستخدم المسجّل، أو null بدل رمي استثناء عند فشل المصادقة.
 * السبب: هذا أمر تفاعلي، ونريد طباعة رسالة ودّية تقود المستخدم إلى `BOB login`
 * بدل إظهار stack trace.
 */
async function getCurrentUser() {
  try {
    return await requireAuthenticatedUser();
  } catch {
    return null;
  }
}

/** تنسيق تاريخ مختصر للقائمة؛ يفوّض مباشرة إلى المنسّق المشترك. */
function formatDate(date: string | Date): string {
  return formatStoredDate(date);
}

/**
 * عرض كل رسائل محادثة واحدة داخل صندوق واحد.
 *
 * السبب: عرض الرسائل سطراً بسطر يفقد الحدود بين الأدوار ويصعب القراءة،
 * أما الصندوق فيجمع المحادثة بصرياً ويوضح وضعها (plan/agent) في العنوان.
 * نقتصر على معاينة قصيرة لكل رسالة كي لا يغرق الطرفية في نصوص طويلة.
 */
async function viewMessages(
  conversationId: string,
  title: string,
  mode: string
) {
  const spinner = yoctoSpinner({ text: "Loading messages..." }).start();
  const messages = await chatService.getMessages(conversationId);
  // نوقف المؤشر قبل الطباعة وإلا تداخلت رسومه مع نص الصندوق
  spinner.stop();

  const formatted = messages
    .map((msg) => {
      // الدور قادم من الـ API؛ أي دور غير user يُعرض كمستجيب
      const who = msg.role === "user" ? "👤 You" : "🤖 Assistant";
      const raw = msg.content;
      let preview: string;
      if (typeof raw === "string") {
        preview = raw;
      } else {
        // بعض الرسائل تُخزَّن ككائنات (أجزاء متعددة/أدوات) وليس نصاً؛
        // نحوّلها إلى JSON للعرض، مع String كخطة أخيرة لو فشل التسلسل.
        try {
          preview = JSON.stringify(raw);
        } catch {
          preview = String(raw);
        }
      }
      // اقتطاع المعاينة يحافظ على مقروئية الصندوق ويمنع إغراق الطرفية
      if (preview.length > 300) preview = preview.slice(0, 300) + "…";
      return `${who}:\n${preview}`;
    })
    .join("\n\n");

  console.log(
    boxen(formatted || "(empty conversation)", {
      padding: 1,
      margin: 1,
      borderStyle: "round",
      borderColor: "cyan",
      // أيقونة الوضع مع بديل 💬 إن كان الوضع غير معروف أو قديماً
      title: `${MODE_ICONS[mode] || "💬"} ${title}`,
    })
  );
}

/**
 * جسم الأمر: يجلب المحادثات ثم يقود المستخدم عبر اختيارين متتاليين
 * (المحادثة، ثم الإجراء) قبل تنفيذ أي عملية.
 */
async function historyAction() {
  console.log(chalk.cyan.bold("\n📜 Conversation History\n"));

  // المصادقة أولاً: بلا هوية لا يمكن تحديد محادثات المستخدم أو صلاحياته
  const user = await getCurrentUser();
  if (!user) {
    console.log(chalk.red("❌ Not authenticated. Please run 'BOB login' first."));
    return;
  }

  const spinner = yoctoSpinner({ text: "Loading conversations..." }).start();
  // سقف 100 محادثة يمنع قائمة ضخمة تُربك الطرفية؛ الأحدث هي الأهم عملياً
  const conversations = await chatService.list(100);
  spinner.stop();

  if (!conversations || conversations.length === 0) {
    console.log(chalk.yellow("No conversations yet. Start one with 'BOB wake-up'!"));
    return;
  }

  // نبني خيارات القائمة من البيانات نفسها: العنوان والوضع وتاريخ آخر تحديث
  // ومعاينة آخر رسالة، حتى يختار المستخدم المحادثة دون فتحها.
  const selectedId = await select({
    message: "Select a conversation:",
    options: conversations.map((conv) => {
      // messages قد تكون غير محمّلة في استجابة القائمة، لذا نستخدم ?. بأمان
      const lastMsg = conv.messages?.[conv.messages.length - 1]?.content;
      let preview = "(no messages)";
      if (lastMsg !== undefined && lastMsg !== null) {
        // المحتوى قد يكون نصاً أو كائن أجزاء؛ نوحّده إلى نص قبل الاقتطاع
        const text = typeof lastMsg === "string" ? lastMsg : JSON.stringify(lastMsg);
        preview = text.length > 60 ? text.slice(0, 60) + "…" : text;
      }
      return {
        value: conv.id,
        label: `${MODE_ICONS[conv.mode] || "💬"} ${conv.title || "Untitled"}`,
        // updatedAt قد يكون فارغاً في السجلات القديمة، فنرجع إلى createdAt
        hint: `${formatDate(conv.updatedAt ?? conv.createdAt)} — ${preview}`,
      };
    }),
  });

  if (isCancel(selectedId)) {
    cancel("History closed.");
    return;
  }

  // بحث دفاعي: قد تكون القائمة تغيّرت بين العرض والاختيار (حذف من جلسة أخرى)
  const conv = conversations.find((c) => c.id === selectedId);
  if (!conv) return;

  const action = await select({
    message: "What do you want to do?",
    options: [
      { value: "resume-plan", label: "📋 Resume in Plan Mode" },
      { value: "resume-agent", label: "🤖 Resume in Agent Mode" },
      { value: "view", label: "👁️  View messages" },
      { value: "delete", label: "🗑️  Delete conversation" },
    ],
  });

  if (isCancel(action)) {
    cancel("History closed.");
    return;
  }

  // العرض للقراءة فقط — لا يعدّل المحادثة ولا يغيّر وضعها
  if (action === "view") {
    await viewMessages(conv.id, conv.title || "Untitled", conv.mode);
    return;
  }

  if (action === "delete") {
    // الحذف نهائي في الخادم (المحادثة ورسائلها)، لذا نطلب تأكيداً صريحاً
    // والقيمة الافتراضية false تحمي من ضغطة Enter عابرة.
    const sure = await confirm({
      message: `Delete "${conv.title || "Untitled"}" and all its messages? This cannot be undone.`,
      initialValue: false,
    });
    if (isCancel(sure) || !sure) {
      cancel("Deletion cancelled.");
      return;
    }
    const deleteSpinner = yoctoSpinner({ text: "Deleting..." }).start();
    // الهوية تُشتق من توكن الجلسة؛ الخادم يتحقق من ملكية المحادثة قبل الحذف.
    await chatService.deleteConversation(conv.id);
    deleteSpinner.success("Conversation deleted");
    return;
  }

  console.log(chalk.cyan(`\n🔄 Resuming "${conv.title || "Untitled"}"...\n`));
  // كل محرك دردشة يعيد الوضع المطلوب التبديل إليه (أو null عند الخروج)،
  // وهذا هو أساس سلسلة التبديل أدناه.
  let nextMode: string | null | undefined = null;
  switch (action) {
    case "resume-plan":
      nextMode = await startPlanChat(conv.id);
      break;
    case "resume-agent":
      nextMode = await startAgentChat(user.id, conv.id);
      break;
  }

  // إذا أعاد وضعٌ ما هدف تبديل (مثل كتابة /agent داخل Plan Mode)،
  // نتابع السلسلة حتى يخرج المستخدم أو لا يتبقى وضع جديد.
  while (nextMode) {
    let next: string | null | undefined = null;
    switch (nextMode) {
      case "plan":
        next = await startPlanChat(conv.id);
        break;
      case "agent":
        next = await startAgentChat(user.id, conv.id);
        break;
      default:
        // وضع غير معروف — نتوقف بأمان بدل الدوران في حلقة لا تنتهي
        return;
    }
    nextMode = next;
  }
}

// تسجيل الأمر مع commander؛ الوصف يظهر في `BOB --help`
export const history = new Command("history")
  .description("List, view, resume or delete past conversations")
  .action(historyAction);