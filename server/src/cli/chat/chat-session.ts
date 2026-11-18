/**
 * جولة المساعد المشتركة (Assistant Turn) بين كل أوضاع المحادثة.
 *
 * أهميتها: توحّد قراءة التاريخ، وبث الإجابة، وعرضها، وحفظها. قبل هذا الملف كان
 * كل وضع يكرّر المنطق ويختلف في التفاصيل، ما أدى إلى أخطاء عرض وحفظ متفرقة.
 */

// chalk للتلوين، وboxen لإطار الإجابة النهائية.
import chalk from "chalk";
import boxen from "boxen";
// مؤشر تحميل أثناء انتظار النموذج، حتى لا تبدو الطرفية متجمدة.
import yoctoSpinner from "yocto-spinner";
// نوع ToolSet من AI SDK لتوصيف الأدوات الممرّرة إلى AIService.
import type { ToolSet } from "ai";
// خدمة الذكاء الاصطناعي المشتركة (بث + إعادة محاولة + معالجة أخطاء).
import { AIService } from "../ai/ai-service.js";
// خدمة المحادثات: القراءة والكتابة على Express API (تاريخ، رسائل، عنوان).
import { chatService } from "../../services/chat.service.js";
// عرض الإجابات غير الحية كـ Markdown منسّق في الطرفية.
import { renderMarkdown } from "./markdown.js";
// سجل التصحيح لقياس عدد الأدوات والخطوات دون إزعاج المستخدم.
import { logger } from "../../lib/logger.js";

/**
 * جولة مساعد واحدة (assistant turn)، مشتركة بين كل أوضاع الدردشة.
 *
 * لماذا جُمعت هنا؟ في السابق كان كل وضع يعيد تنفيذ تحميل التاريخ والبث
 * والعرض والحفظ بنفسه، فتباعدت السلوكيات (وضع كان يطبع Markdown مرتين، وآخر
 * لم يحفظ رسالة المساعد إطلاقاً). الآن هذا هو التنفيذ الوحيد: أي إصلاح في
 * الحفظ أو العرض أو معالجة الأخطاء ينطبق على Plan وAgent وأي وضع مستقبلي.
 *
 * الفصل متعمّد: هذا الملف لا يعرف كيف يبدأ الوضع ولا كيف يتحقق من المستخدم؛
 * مسؤوليته فقط "خذ رسالة المستخدم وأعطني رد المساعد".
 */

// نفس نسخة chatService التي يصدّرها الخدمة — نسخة واحدة لكل أوضاع الدردشة.
export { chatService };

/** سجل فرعي باسم "chat" لتمييز رسائل هذه الطبقة عند التصحيح. */
const log = logger.child("chat");

/** خيارات جولة المساعد التي يضبطها كل وضع حسب سلوكه. */
export interface AssistantTurnOptions {
  /** المحادثة التي نقرأ منها التاريخ ونحفظ فيها الإجابة. */
  conversationId: string;
  /** موجّه النظام / التعليمات الخاص بهذا الوضع. */
  system: string;
  /** الأدوات المتاحة؛ غيابها يعني محادثة نصية فقط. */
  tools?: ToolSet;
  /** إظهار النص أثناء وصوله بالبث بدل الاكتفاء بالإجابة النهائية. */
  live?: boolean;
  /** نص مؤشر الانتظار (افتراضياً "AI is thinking..."). */
  thinkingLabel?: string;
  /** حفظ إجابة المساعد في المحادثة (الافتراضي true). */
  persist?: boolean;
}

/**
 * حفظ رسالة المستخدم في المحادثة.
 *
 * التسمية التلقائية للمحادثة تتم على الخادم من أول رسالة مستخدم
 * (autoTitle في addMessage endpoint)، فلا حاجة لطلب قراءة إضافي هنا.
 */
export async function recordUserTurn(
  conversationId: string,
  userInput: string
): Promise<void> {
  await chatService.addMessage(conversationId, "user", userInput);
}

/**
 * بث إجابة مساعد واحدة، عرضها، ثم حفظها في المحادثة.
 * يُعيد النص النهائي (بعد trim) حتى يستطيع المستدعي استخدامه إن احتاج.
 */
export async function runAssistantTurn(options: AssistantTurnOptions): Promise<string> {
  // نبدأ المؤشر قبل بناء الخدمة أيضاً، لأن التهيئة قد تتضمن تحميل حزمة مزوّد.
  const spinner = yoctoSpinner({
    text: options.thinkingLabel ?? "AI is thinking...",
    color: "cyan",
  }).start();

  try {
    const aiService = await AIService.create();
    // التاريخ يُقرأ بعد حفظ رسالة المستخدم في `recordUserTurn`، لذا يشملها.
    const rawMessages = await chatService.getMessages(options.conversationId);
    // تحويل رسائل التخزين إلى ModelMessage المفهومة لدى AI SDK.
    const formatted = chatService.formatMessagesForAI(rawMessages);

    const result = await aiService.stream({
      messages: formatted,
      system: options.system,
      tools: options.tools,
      onTextChunk: (chunk) => {
        // في الوضع غير الحيّ نُبقي المؤشر يعمل ولا نطبع شيئاً حتى النهاية.
        if (!options.live) return;
        // أول جزء نصي يعني أن النموذج بدأ يجيب: نوقف المؤشر ونطبع فوراً.
        if (spinner.isSpinning) spinner.stop();
        process.stdout.write(chunk);
      },
      onToolCall: (call) => {
        // إيقاف المؤشر مؤقتاً لطباعة سطر الأداة، ثم إعادة تشغيله لأن
        // النموذج قد يستغرق وقتاً في الخطوة التالية.
        if (spinner.isSpinning) spinner.stop();
        console.log(chalk.cyan(`\n🔧 Using tool: ${chalk.bold(call.toolName)}\n`));
        spinner.start();
      },
      onStatus: (message) => {
        // إشعار تبديل النموذج البديل: نوقف المؤشر ونطبع الرسالة ثم نعيده،
        // حتى لا تتداخل الكتابة مع مؤشر التحميل.
        if (spinner.isSpinning) spinner.stop();
        console.log(chalk.gray(`\n${message}`));
        spinner.start();
      },
    });

    if (spinner.isSpinning) spinner.success("Done");

    const answer = result.content.trim();
    if (options.live) {
      // النص طُبع أثناء البث؛ نضيف سطرين لإنهاء الكتلة قبل رسالة المستخدم التالية.
      console.log("\n");
    } else {
      // الوضع غير الحيّ: نعرض الإجابة كاملة داخل إطار بعد اكتمالها.
      console.log(
        boxen(renderMarkdown(answer || "(empty response)"), {
          padding: 1,
          margin: { left: 2, bottom: 1 },
          borderStyle: "round",
          borderColor: "green",
          title: "🤖 Assistant",
          titleAlignment: "left",
        })
      );
    }

    // لا نحفظ إجابة فارغة: كانت ستُلوّث التاريخ وتُربك النموذج في الجولة التالية.
    if (options.persist !== false && answer.length > 0) {
      await chatService.addMessage(options.conversationId, "assistant", answer);
    }
    if (result.toolCalls.length > 0) {
      // تفاصيل التشخيص في السجل فقط؛ المستخدم لا يحتاج عدد الخطوات.
      log.debug(
        `Turn used ${result.toolCalls.length} tool call(s) over ${result.steps} step(s)`
      );
    }

    return answer;
  } catch (error) {
    // نُغلق المؤشر بحالة خطأ قبل إعادة إلقاء الاستثناء، وإلا بقي يدور للأبد
    // فوق رسالة الخطأ التي سيعرضها المستدعي.
    if (spinner.isSpinning) spinner.error("The AI request failed");
    throw error;
  }
}