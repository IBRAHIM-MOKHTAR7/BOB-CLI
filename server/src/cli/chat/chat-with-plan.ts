/**
 * وضع Plan Mode: محادثة تفاعلية مع أدوات يختارها المستخدم بنفسه.
 *
 * أهميته: هو وضع العمل التفاعلي على الكود — يستكشف المشروع، يقرأ
 * الملفات، ويقترح تعديلات، دون أن يملك حرية إنشاء تطبيق كامل كما في Agent Mode.
 */

// chalk للتلوين، وboxen لإطارات التعليمات والرسائل.
import chalk from "chalk";
import boxen from "boxen";
// عناصر @clack/prompts: إدخال نصي، تأكيدات، وبانرات البداية/النهاية.
import { text, isCancel, intro, outro } from "@clack/prompts";
// مصادقة المستخدم وفتح/استئناف المحادثة — منطق مشترك بين الأوضاع.
import {
  requireAuthenticatedUser,
  openConversation,
  printUserMessage,
} from "./session-context.js";
// حفظ رسالة المستخدم وتنفيذ جولة مساعد واحدة (بث + عرض + حفظ).
import { recordUserTurn, runAssistantTurn } from "./chat-session.js";
// بناء موجّه النظام الذي يشرح الأدوات المفعلة وسياق المشروع للنموذج.
import { buildPlanSystemPrompt } from "./system-prompts.js";
// منتقي الأدوات المشترك — نفس الواجهة التي تستخدمها بقية الأوضاع.
import { selectTools } from "../tools/tool-selector.js";
// سجل الأدوات: الكتالوج والاختيار والأدوات الجاهزة للتمرير إلى AI SDK.
import {
  toolCatalog,
  setToolSelection,
  getEnabledToolIds,
  getEnabledToolNames,
  getEnabledTools,
} from "../tools/tool-registry.js";
// نوع ToolSet لتعريف متغير الأدوات الممرّر إلى جولة المساعد.
import type { ToolSet } from "ai";

/**
 * وضع Plan Mode — مساعد برمجي تفاعلي يختار المستخدم أدواته.
 *
 * الفكرة: هذا الوضع لا ينفّذ مشروعاً كاملاً تلقائياً (هذا عمل Agent Mode)، بل
 * يحاور المستخدم ويستكشف ويعدّل باستخدام الأدوات التي وافق عليها فقط. لذلك
 * اختيار الأدوات خطوة أولى إلزامية: هي حدود قدرة النموذج وحدود الأمان معاً.
 */

/** بناء موجّه النظام مع ذكر الأدوات المفعلة فعلياً فقط. */
function buildSystemPrompt(enabledIds: string[]): string {
  // نفلتر الكتالوج بالمعرّفات المختارة، حتى لا يرى النموذج أدوات معطّلة
  // ويحاول استدعاءها. الوصف يأتي من الكتالوج نفسه ليبقى مصدر حقيقة واحداً.
  const enabled = toolCatalog
    .filter((t) => enabledIds.includes(t.id))
    .map((t) => ({ id: t.id, name: t.name, description: t.description }));
  return buildPlanSystemPrompt({
    cwd: process.cwd(),
    platform: process.platform,
    enabledTools: enabled,
  });
}

/**
 * حلقة محادثة Plan Mode.
 * تُعيد اسم الوضع التالي عند تبديل المستخدم ("agent")، أو undefined/null عند الخروج.
 * إعادة اسم الوضع بدل الاستدعاء المباشر تمنع الاستدعاء المتداخل بين الأوضاع
 * وتحافظ على تحكّم واحد في دورة الحياة من الأعلى.
 */
async function planLoop(conversationId: string): Promise<string | null | undefined> {
  const enabledNames = getEnabledToolNames();
  const helpBox = boxen(
    `${chalk.gray("• Type your message and press Enter")}\n` +
      `${chalk.gray("• AI has access to:")} ${enabledNames.length > 0 ? enabledNames.join(", ") : "No tools"}\n` +
      `${chalk.gray('• Type "exit" to end the session')}\n` +
      `${chalk.gray("• Type /agent to switch to Agent Mode")}\n` +
      `${chalk.gray("• Press Ctrl+C to quit anytime")}`,
    {
      padding: 1,
      margin: { bottom: 1 },
      borderStyle: "round",
      borderColor: "gray",
      dimBorder: true,
    }
  );
  console.log(helpBox);

  while (true) {
    const rawInput = await text({
      message: chalk.cyan("💬 Your message"),
      placeholder: "Type your message...",
      // نرفض الفراغ محلياً بدل إرسال رسالة فارغة تستهلك طلباً من الحصة.
      validate: (v) => (!v || !v.trim()) ? "Message cannot be empty" : undefined,
    });

    if (isCancel(rawInput)) process.exit(0);
    const userInput = String(rawInput).trim();

    if (userInput.toLowerCase() === "exit") {
      // الخروج الودود لا يترك مؤشرات أو جلسات معلّقة.
      console.log(
        boxen(chalk.yellow("Plan session ended. Goodbye! 👋"), {
          padding: 1,
          margin: 1,
          borderStyle: "round",
          borderColor: "yellow",
        })
      );
      break;
    }

    const slash = userInput.toLowerCase();
    // الأوامر التي تبدأ بـ / تُعالج محلياً ولا تُرسل إلى النموذج إطلاقاً،
    // حتى لا تُستهلك رموز على تعليمات إدارة الجلسة.
    if (slash.startsWith("/")) {
      if (slash === "/agent") {
        // نُعيد الوضع التالي بدل تشغيل Agent Mode هنا: الحلقة الخارجية تملك التبديل.
        console.log(chalk.cyan("\n🔄 Switching to Agent Mode...\n"));
        return "agent";
      }
      if (slash === "/plan") {
        console.log(chalk.yellow("\n📋 You're already in Plan Mode.\n"));
        continue;
      }
      if (slash === "/help" || slash === "/commands") {
        console.log(helpBox);
        continue;
      }
      console.log(chalk.red(`\n❌ Unknown command: ${slash}\n`));
      continue;
    }

    // عرض رسالة المستخدم في الإطار الأزرق الموحّد قبل إرسالها للنموذج.
    printUserMessage(userInput);

    // الحفظ قبل استدعاء النموذج: إذا فشل الطلب يبقى سؤال المستخدم في التاريخ
    // بدل أن يضيع ويُعيد كتابته.
    await recordUserTurn(conversationId, userInput);

    // نقرأ الاختيار من السجل العام (وليس من قيمة سابقة محلية) حتى يبقى متسقاً
    // مع أي تغيير حدث خارج هذه الحلقة.
    const toolIds = getEnabledToolIds();
    // كائن فارغ قد يُربك النموذج، لذا نُمرّر undefined عند عدم اختيار أدوات.
    const tools: ToolSet | undefined = toolIds.length > 0 ? await getEnabledTools() : undefined;
    const systemPrompt = buildSystemPrompt(toolIds);

    // live: true لأن Plan Mode تفاعلي؛ النص يظهر أثناء البث بدل انتظار الإطار.
    await runAssistantTurn({
      conversationId,
      system: systemPrompt,
      tools,
      live: true,
      thinkingLabel: "BOB is thinking...",
    });
  }
}

/** خيارات دخول وضع Plan Mode. */
export interface PlanChatOptions {
  /**
   * معرّفات أدوات مختارة مسبقاً (مثلاً من شاشة `BOB up` التي تسأل عن
   * الأدوات قبل اختيار الوضع). عند تمريرها لا نعيد سؤال المستخدم؛
   * وعند غيابها نسأل هنا كالمعتاد (مسار `BOB history` مثلاً).
   */
  toolIds?: string[];
}

/** نقطة الدخول العامة لوضع Plan Mode. */
export async function startPlanChat(
  conversationId: string | null = null,
  options: PlanChatOptions = {}
): Promise<string | null | undefined> {
  try {
    intro(
      boxen(chalk.bold.cyan("📋 BOB AI — Plan Mode"), {
        padding: 1,
        borderStyle: "double",
        borderColor: "cyan",
      })
    );

    // المصادقة أولاً: لا معنى لاختيار أدوات قبل التأكد من هوية المستخدم والخادم.
    await requireAuthenticatedUser();
    // إن وصلت الأدوات مختارة من الشاشة السابقة (BOB up) نطبّقها مباشرة،
    // وإلا نسأل المستخدم هنا — فيبقى الوضع قابلاً للاستئناف من history.
    if (options.toolIds) {
      setToolSelection(options.toolIds);
    } else {
      await selectTools();
    }

    const conversation = await openConversation(conversationId, "plan", {
      title: "Plan Mode Session",
      borderColor: "cyan",
      activeTools: getEnabledToolNames(),
    });

    const nextMode = await planLoop(conversation.id);

    // تصفير الاختيار بعد الخروج حتى لا تتسرّب أدوات جلسة سابقة إلى جلسة جديدة
    // في العملية نفسها (مثلاً عند تبديل الوضع ثم العودة).
    setToolSelection([]);

    if (nextMode) return nextMode;
    outro(chalk.green("✨ Thanks for using Plan Mode!"));
  } catch (error: unknown) {
    // حتى عند الفشل نُصفّر الأدوات: الحالة العامة يجب ألا تبقى ملوّثة.
    setToolSelection([]);
    const message = error instanceof Error ? error.message : String(error);
    console.log(
      boxen(chalk.red(`❌ Error: ${message}`), {
        padding: 1,
        margin: 1,
        borderStyle: "round",
        borderColor: "red",
      })
    );
    // خطأ في التهيئة/Mode switching لا يمكن المتابعة بعده؛ الخروج برمز 1 يخبر
    // الطرفية (والسكربتات) أن العملية فشلت.
    process.exit(1);
  }
}