/**
 * منتقي الأدوات التفاعلي المشترك بين كل أوضاع الدردشة.
 *
 * أهمية الملف: هو الواجهة الوحيدة التي يمنح بها المستخدم BOB صلاحيات إضافية
 * (تنفيذ أوامر، كتابة ملفات، تنزيل...). استُخرج من `chat-with-plan.ts` حيث
 * كان الطريقة الوحيدة لتفعيل الأدوات، فلم يستطع Agent Mode ولا الدردشة
 * العادية استخدام السجل إطلاقاً. يعمل على نفس مصفوفة `toolCatalog` ودوال
 * الاختيار التي تستخدمها الأوضاع، لذا ما يُفعّل هنا يسري فوراً في كل مكان.
 */

// chalk لتلوين الرسائل، وboxen لصندوق تأكيد الأدوات المفعّلة
import chalk from "chalk";
import boxen from "boxen";
import { multiselect, isCancel } from "@clack/prompts";
// دوال السجل المشتركة: نقرأ القائمة، نطبّق الاختيار، ثم نعيد النتيجة
import {
  getEnabledToolIds,
  setToolSelection,
  toolCatalog,
} from "./tool-registry.js";

/**
 * عرض قائمة الأدوات والسماح باختيار أكثر من واحدة.
 *
 * نعيد المعرّفات المفعّلة بدل void كي يستطيع المستدعي معرفة ما اختاره
 * المستخدم فوراً (لعرضه أو لتمريره إلى الجلسة) دون إعادة قراءة السجل.
 */
export async function selectTools(): Promise<string[]> {
  // نبني الخيارات من السجل مباشرة، فيظهر أي وصف محدّث تلقائياً
  const options = toolCatalog.map((entry) => ({
    value: entry.id,
    label: entry.name,
    hint: entry.description,
  }));

  const selection = await multiselect({
    message: chalk.cyan("🔧 Select tools to enable (Space = toggle, Enter = confirm):"),
    options,
    // السماح بلا اختيار مقصود: BOB يستطيع الإجابة من معرفته دون أدوات
    required: false,
  });

  if (isCancel(selection)) {
    // إلغاء صريح من المستخدم — نخرج بنجاح بلا تفعيل أي أداة
    console.log(chalk.yellow("\n Cancelled — no tools selected.\n"));
    process.exit(0);
  }

  // multiselect يعيد مصفوفة قيم، لكننا نتحقق احتياطاً من الشكل
  const ids = Array.isArray(selection) ? selection.map(String) : [];

  // setToolSelection تعطّل كل أداة غير موجودة في الاختيار، ثم تفعّل المختارة.
  // لا نستدعي resetTools() بعدها: كان ذلك يمحو الاختيار ويترك القائمة فارغة.
  setToolSelection(ids);

  if (ids.length === 0) {
    // توضيح صريح: غياب الأدوات ليس خطأ، لكنه يغيّر ما يستطيعه النموذج.
    console.log(chalk.yellow("\n  No tools selected — AI will work without tools.\n"));
  } else {
    // تأكيد بصري للاختيار يمنع الالتباس قبل بدء المحادثة.
    console.log(
      boxen(
        chalk.green(
          "Enabled tools:\n" +
            ids
              .map((id) => `  • ${toolCatalog.find((t) => t.id === id)?.name}`)
              .join("\n")
        ),
        {
          padding: 1,
          margin: { top: 1, bottom: 1 },
          borderStyle: "round",
          borderColor: "green",
          title: "🛠️  Active Tools",
          titleAlignment: "center",
        }
      )
    );
  }

  return getEnabledToolIds();
}