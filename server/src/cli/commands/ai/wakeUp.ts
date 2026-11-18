/**
 * أمر `BOB wakeup` (واختصاره `BOB up`) — بوابة الدخول اليومية إلى BOB.
 *
 * أهمية الملف: هو أقصر طريق من الطرفية إلى محادثة فعّالة. يتحقق من الجلسة،
 * يجلب اسم المستخدم لعرض ترحيب شخصي، ثم يتركه يختار بين Plan Mode وAgent Mode
 * مع إمكانية التبديل أثناء الجلسة. أي خلل هنا يعني أن المستخدم لن يستطيع
 * الوصول إلى بقية الأوامر التفاعلية، لذا نركز على رسائل إرشاد واضحة.
 */

// chalk للتلوين، وCommand لتعريف أمر commander
import chalk from "chalk";
import { Command } from "commander";
// مؤشر تحميل خفيف أثناء جلب بيانات المستخدم
import yoctoSpinner from "yocto-spinner";
// دوال الجلسة المشتركة مع login — مصدر واحد لقاعدة "هل التوكن صالح؟"
import { getStoredToken, isTokenExpired } from "../auth/login.js";
// مكوّنات clack لاختيار الوضع والأدوات والتعامل مع الإلغاء
import { select, isCancel, cancel } from "@clack/prompts";
// محركا الدردشة اللذان يديران الحلقة التفاعلية الفعلية
import { startPlanChat } from "../../chat/chat-with-plan.js";
import { startAgentChat } from "../../chat/chat-with-ai-agent.js";
// منتقي الأدوات المشترك — يُسأل عنه قبل اختيار الوضع حتى يعرف المستخدم
// صلاحيات BOB مسبقاً ثم يقرر أين يستعملها.
import { selectTools } from "../../tools/tool-selector.js";
// عميل API الموحّد بدل fetch مباشر، لضمان المصادقة ومعالجة الأخطاء نفسها
import { apiRequest } from "../../lib/api-client.js";

/**
 * جسم الأمر: تحقق من الجلسة → جلب المستخدم → اختيار الوضع → تشغيله.
 * كل خطوة فاشلة تُنهي الأمر برسالة قابلة للتنفيذ، لا برمي استثناء.
 */
const wakeUpAction = async () => {
  // نقرأ التوكن مرة واحدة ونمرّره للفحص التالي بدل قراءة الملف مرتين
  const token = await getStoredToken();

  if (!token?.access_token) {
    console.log(chalk.red("❌ Not authenticated. Please run 'BOB login' first."));
    return;
  }

  if (await isTokenExpired(token)) {
    console.log(chalk.yellow("⏳ Your session has expired. Please run 'BOB login' again."));
    return;
  }

  const spinner = yoctoSpinner({ text: "Fetching User Information..." });
  spinner.start();

  // نجلب الاسم فقط لعرض ترحيب شخصي؛ فشل الطلب لا يُفشل الأمر مباشرة
  // بل يُترك للفحص أدناه كي نطبع رسالة موحّدة بدل خطأ شبكة خام.
  let user: { name?: string } | null = null;
  try {
    const data = await apiRequest<{ user?: { name?: string } }>("/api/me");
    user = data?.user ?? null;
  } catch {
    // الخادم غير قابل للوصول أو فشلت المصادقة — تُعالَج بالرسالة التالية
  }

  spinner.stop();

  if (!user) {
    console.log(chalk.yellow("⚠️  User session not found or expired. Please run 'BOB login' again."));
    return;
  }

  // "Developer" اسم بديل إن كان الحساب بلا اسم، حتى لا يظهر "Welcome back, undefined"
  console.log(chalk.green(`\n👋 Welcome back, ${chalk.bold(user.name || "Developer")}!\n`));

  // الخطوة الأولى إلزامية: اختيار الأدوات قبل الوضع. Plan Mode يستهلكها
  // مباشرة، ولو اختار المستخدم Agent Mode تبقى محفوظة له إن عاد إلى Plan
  // لاحقاً في نفس الجلسة — فلا نُجبره على إعادة السؤال عند التبديل.
  const toolIds = await selectTools();

  const choice = await select({
    message: "Select a mode (switch anytime with /plan /agent):",
    options: [
      {
        value: "plan",
        label: "Plan Mode",
        hint: "Select tools → chat with AI using your chosen tools",
      },
      {
        value: "agent",
        label: "Agent Mode",
        hint: "Autonomous application generator",
      },
    ],
  });

  if (isCancel(choice)) {
    cancel("Operation cancelled.");
    return;
  }

  // تشغيل الوضع المختار. كل وضع يستطيع إعادة التحكم للآخر بإرجاع نص
  // (مثل كتابة /agent داخل Plan Mode)، فنكرر التشغيل حتى لا يبقى وضع تالٍ.
  // الأدوات المختارة تُمرَّر لأول دخول إلى Plan Mode فقط؛ الدخول اللاحق
  // (مثلاً بعد التبديل من Agent) يسأل من جديد لأن اختيار الجلسة السابقة
  // صُفّر عند خروج Plan Mode.
  let nextMode: string | null | undefined = String(choice);
  let pendingToolIds: string[] | undefined = toolIds;
  while (nextMode) {
    let next: string | null | undefined = null;
    switch (nextMode) {
      case "plan":
        next = pendingToolIds
          ? await startPlanChat(null, { toolIds: pendingToolIds })
          : await startPlanChat();
        pendingToolIds = undefined;
        break;
      case "agent":
        next = await startAgentChat();
        break;
      default:
        // وضع غير معروف — نتوقف بدل الدوران إلى ما لا نهاية
        return;
    }
    nextMode = next;
  }
};

// `up` اختصار يومي متوقع، و`wakeup` الاسم الكامل؛ كلاهما يشير لنفس المنطق
export const wakeUp = new Command("wakeup")
  .aliases(["up"])
  .description("Wake up the AI assistant")
  .action(wakeUpAction);