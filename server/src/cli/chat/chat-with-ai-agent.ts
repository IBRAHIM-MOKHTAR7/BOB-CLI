/**
 * وضع Agent Mode: مولّد تطبيقات مستقل يكتب الملفات وينفّذ خطوات البناء.
 *
 * أهميته: يمثّل المسار الإنتاجي في BOB — من وصف نصي إلى تطبيق كامل قابل للتشغيل
 * على جهاز المستخدم، مع تأكيد صريح قبل الكتابة وحفظ سياق المحادثة.
 */

// chalk للتلوين، وboxen لصناديق التعليمات والرسائل.
import chalk from "chalk";
import boxen from "boxen";
// عناصر @clack/prompts: إدخال نصي، تأكيدات، إلغاء، وبانرات البداية/النهاية.
import { text, isCancel, cancel, intro, outro, confirm } from "@clack/prompts";
// خدمة الذكاء الاصطناعي التي تُنفّذ التوليد المهيكل وتمرّر الأخطاء المعالجة.
import { AIService } from "../ai/ai-service.js";
// مولّد التطبيق: يحوّل الموجّه إلى ملفات وأوامر إعداد على القرص.
import { generateApplication } from "../../config/agent.config.js";
// بناء موجّه التوليد المشترك الذي يفرض البنية والاكتمال ومعايير الجودة.
import { buildAgentGenerationPrompt } from "./system-prompts.js";
// مصادقة المستخدم وفتح/استئناف محادثة Agent — منطق مشترك مع بقية الأوضاع.
import {
  requireAuthenticatedUser,
  openConversation,
  printUserMessage,
} from "./session-context.js";
// حفظ رسالة المستخدم وخدمة المحادثات المشتركة.
import { chatService, recordUserTurn } from "./chat-session.js";

/**
 * وضع Agent Mode — مولّد تطبيقات مستقل (autonomous application generator).
 *
 * الفرق عن Plan Mode: هنا لا نتبادل الحوار حول الكود فقط، بل نطلب من النموذج
 * إنتاج تطبيق كامل (ملفات + أوامر إعداد) وحفظه على القرص. لذلك:
 *   • نطلب تأكيداً صريحاً قبل الكتابة في مجلد المستخدم الحالي (خطوة أمان).
 *   • نستخدم مسار التوليد المهيكل (Zod schema) لضمان شكل نتيجة قابل للتنفيذ.
 *   • نُبقي المحادثة محفوظة حتى يمكن تتبّع ما طلبه المستخدم وما أُنشئ.
 *
 * المصادقة وتهيئة المحادثة تأتيان الآن من مساعدات `session-context` المشتركة،
 * لذا لم يعد هذا الملف يكرّر `getUserFromToken()` كما كان سابقاً.
 */

/**
 * حلقة Agent Mode: تطلب وصفاً، تولّد التطبيق، تعرض النتيجة، وتُتيح التكرار.
 * تُعيد "plan" إذا طلب المستخدم التبديل إلى Plan Mode، وإلا null/undefined.
 */
async function agentLoop(
  conversationId: string,
  aiService: AIService
): Promise<string | null | undefined> {
  // صندوق تعليمات يُعرض مرة عند البدء ويُعاد عند /help: يشرح قدرات الوضع
  // وأمثلته، لأن مستخدم CLI قد لا يعرف ما الذي يستطيع طلبه.
  const helpBox = boxen(
    `${chalk.cyan.bold("What can the agent do?")}\n\n` +
      `${chalk.gray("• Generate complete applications from descriptions (for editing existing projects, use Plan Mode with file tools)")}\n` +
      `${chalk.gray("• Create all necessary files and folders")}\n` +
      `${chalk.gray("• Include setup instructions and commands")}\n` +
      `${chalk.gray("• Generate production-ready code")}\n\n` +
      `${chalk.yellow.bold("Examples:")}\n` +
      `${chalk.white("• \"Build a todo app with React and Tailwind\"")}\n` +
      `${chalk.white("• \"Create a REST API with Express and MongoDB\"")}\n` +
      `${chalk.white("• \"Make a weather app using OpenWeatherMap API\"")}\n\n` +
      `${chalk.gray("Type /plan to switch to Plan Mode anytime")}\n` +
      `${chalk.gray('Type "exit" to end the session')}`,
    {
      padding: 1,
      margin: { bottom: 1 },
      borderStyle: "round",
      borderColor: "cyan",
      title: "💡 Agent Instructions",
    }
  );
  console.log(helpBox);

  while (true) {
    const rawInput = await text({
      message: chalk.magenta("🤖 What would you like to build?"),
      placeholder: "Describe your app...",
    });

    if (isCancel(rawInput)) {
      // إلغاء الإدخال (Ctrl+C) ينهي الوضع فوراً بدل إبقاء العملية معلّقة.
      cancel(chalk.yellow("Agent mode cancelled"));
      process.exit(0);
    }

    const userInput = String(rawInput).trim();
    // إدخال فارغ: نُعيد السؤال بدل إرسال طلب بلا وصف.
    if (!userInput) continue;

    // أوامر الشرطة المائلة تُعالج محلياً ولا تُرسل إلى النموذج.
    if (userInput.toLowerCase().startsWith("/")) {
      const slash = userInput.toLowerCase();
      if (slash === "/plan") {
        // نُعيد الوضع التالي لتتولى الحلقة الخارجية التبديل (نفس عقد Plan Mode).
        console.log(chalk.cyan("\n🔄 Switching to Plan Mode...\n"));
        return "plan";
      }
      if (slash === "/help" || slash === "/commands") {
        console.log(helpBox);
        continue;
      }
      console.log(chalk.red(`\n❌ Unknown command: ${slash}\n`));
      continue;
    }

    // عرض الطلب في الإطار الأزرق الموحّد لتأكيد ما سيُرسل إلى النموذج.
    printUserMessage(userInput, "👤 Your Request");

    // حفظ الطلب قبل التوليد: إن فشل التوليد يبقى الطلب في تاريخ المحادثة.
    await recordUserTurn(conversationId, userInput);

    try {
      await aiService.init();
      // لا حاجة إلى cast: `AIServiceLike` يطلب `generateStructured` وهي طريقة
      // عامة في AIService. موجّه المستخدم يُبنى من مكتبة الموجّهات المشتركة
      // لتبقى قواعد الجودة في مكان واحد.
      const agentPrompt = buildAgentGenerationPrompt(userInput, { platform: process.platform });
      const result = await generateApplication(agentPrompt, aiService, process.cwd());

      if (result && result.success) {
        // رسالة موجزة تُخزَّن في المحادثة: المستخدم يرى المجلد وعدد الملفات
        // وأوامر الإعداد، فيستطيع تشغيل المشروع دون تخمين.
        const responseMessage =
          `Generated application: ${result.folderName}\n` +
          `Files created: ${result.files.length}\n` +
          `Location: ${result.appDir}\n\n` +
          `Setup commands:\n${result.commands.join("\n")}`;
        await chatService.addMessage(conversationId, "assistant", responseMessage);

        const shouldContinue = await confirm({
          message: chalk.cyan("Would you like to generate another application?"),
          initialValue: false,
        });

        if (isCancel(shouldContinue) || !shouldContinue) {
          // الافتراضي "لا" حتى لا تُنشأ تطبيقات إضافية بالخطأ.
          console.log(chalk.yellow("\n👋 Great! Check your new application.\n"));
          break;
        }
      } else {
        // نتيجة بلا success تعني أن المولّد لم يُكمل؛ نرمي خطأ موحّداً ليدخل
        // مسار المعالجة أدناه (عرض + إمكانية إعادة المحاولة).
        throw new Error("Generation returned no result");
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(chalk.red(`\n❌ Error: ${message}\n`));
      // نحفظ الخطأ كرسالة مساعد حتى يظل السياق صادقاً عند استئناف المحادثة.
      await chatService.addMessage(conversationId, "assistant", `Error: ${message}`);

      const retry = await confirm({
        message: chalk.cyan("Would you like to try again?"),
        initialValue: true,
      });
      if (isCancel(retry) || !retry) break;
    }
  }

  return null;
}

/**
 * نقطة الدخول العامة لوضع Agent Mode.
 * `userId` اختياري للاختبار أو للاستدعاء من مسار يملك هوية مسبقاً؛ وإلا نتحقق
 * من التوكن عبر `requireAuthenticatedUser`.
 */
export async function startAgentChat(
  userId?: string,
  conversationId: string | null = null
): Promise<string | null | undefined> {
  try {
    intro(
      boxen(
        chalk.bold.magenta("🤖 BOB AI - Agent Mode\n\n") +
          chalk.gray("Autonomous Application Generator"),
        {
          padding: 1,
          borderStyle: "double",
          borderColor: "magenta",
        }
      )
    );

    // إن مُرّر userId نثق به (المستدعي تحقق مسبقاً)؛ وإلا نتحقق من الجلسة كاملة.
    if (!userId) await requireAuthenticatedUser();

    // تأكيد أمان إلزامي: الوضع سيكتب ملفات في مجلد العمل الحالي، وقد يكون
    // مجلداً مهماً. الموافقة الصريحة أفضل من الكتابة دون علم المستخدم.
    const shouldContinue = await confirm({
      message: chalk.yellow("⚠️  The agent will create files and folders in the current directory. Continue?"),
      initialValue: true,
    });

    if (isCancel(shouldContinue) || !shouldContinue) {
      cancel(chalk.yellow("Agent mode cancelled"));
      process.exit(0);
    }

    const conversation = await openConversation(conversationId, "agent", {
      title: "Agent Session",
      borderColor: "magenta",
      // Agent Mode لا يمرّر أدوات من سجل toolCatalog: التوليد يتم عبر
      // generateStructured (مخطط Zod واحد) لا عبر استدعاءات أدوات متكررة،
      // فإظهار قائمة أدوات ثابتة هنا كان ادعاءً غير صحيح للمستخدم. نُبقي
      // الحقل فارغاً ليظهر "Tools: none" بصدق في رأس المحادثة.
      activeTools: [],
    });

    // نُنشئ الخدمة مرة واحدة ونمرّرها للحلقة: تجنّب إعادة تحميل المزوّد لكل طلب.
    const aiService = await AIService.create();
    const nextMode = await agentLoop(conversation.id, aiService);

    // عند طلب تبديل الوضع نُعيد الاسم للأعلى بدل تشغيل الوضع الآخر هنا.
    if (nextMode) return nextMode;
    outro(chalk.green.bold("\n✨ Thanks for using Agent Mode!"));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    // فشل التهيئة (مصادقة/إعدادات/شبكة) لا يمكن متابعة الجلسة بعده.
    console.log(
      boxen(chalk.red(`❌ Error: ${message}`), {
        padding: 1,
        margin: 1,
        borderStyle: "round",
        borderColor: "red",
      })
    );
    process.exit(1);
  }
}
