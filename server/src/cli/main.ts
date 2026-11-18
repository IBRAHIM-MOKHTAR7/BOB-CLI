#!/usr/bin/env node

/**
 * نقطة الدخول الرئيسية لواجهة أوامر BOB (BOB CLI).
 *
 * دور هذا الملف: تجميع أوامر CLI (login/logout/whoami وwake-up/history/setup/
 * doctor) في كائن `Command` واحد من commander، وطباعة البانر، وقراءة الإصدار
 * الحقيقي من package.json. لا يحتوي منطق الأعمال نفسه؛ كل أمر يعيش في ملفه
 * المستقل تحت `commands/`، وهذا الملف مجرد "موزّع" (dispatcher) وواجهة عرض.
 *
 * لماذا الإصدار يُقرأ من الملف ولا يُكتب ثابتاً؟ لأن النسخة الثابتة تنحرف عن
 * النسخة المنشورة فعلياً، فتصبح تقارير الأخطاء (BOB doctor) مضللة. كذلك تثبيت
 * dotenv هنا يضمن أن كل الأوامر ترى نفس متغيرات البيئة قبل تنفيذها.
 */

// وحدات Node الأساسية: قراءة الملفات، بناء المسارات، وتحويل import.meta.url إلى مسار.
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "url";
// تحميل متغيرات البيئة من ملفات .env قبل أي أمر يحتاج مفاتيح/عناوين.
import dotenv from "dotenv";
// chalk لتلوين مخرجات الطرفية، وfiglet لرسم شعار BOB بنص كبير.
import chalk from "chalk";
import figlet from "figlet";
// commander: تعريف الأوامر والخيارات وطباعة المساعدة.
import { Command } from "commander";
// أوامر المصادقة: تسجيل الدخول/الخروج وعرض الهوية الحالية.
import { login, logout, whoami } from "./commands/auth/login.js";
// أوامر الذكاء الاصطناعي: بدء الجلسة، سجل المحادثات، الإعداد، والفحص الصحي.
import { wakeUp } from "./commands/ai/wakeUp.js";
import { history } from "./commands/ai/history.js";
import { setup } from "./commands/ai/setup.js";
import { doctor } from "./commands/ai/doctor.js";

// مسار المجلد الحالي محسوب من import.meta.url لأن ESM لا يوفّر __dirname جاهزاً.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// التحميل الأول يقرأ .env من مجلد التشغيل الحالي (سلوك dotenv الافتراضي).
dotenv.config();
// التحميل الثاني يقرأ .env الموجود بجوار جذر الحزمة (خادم BOB)، لأن CLI قد
// يُشغَّل من أي مجلد ولا يرى ملف البيئة الخاص بالخادم في الحالة الأولى.
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

/**
 * قراءة الإصدار من `package.json` المثبّت بدل كتابته ثابتاً.
 *
 * `dist/cli/main.js` يقع على مستويين تحت جذر الحزمة في الحالتين — نسخة
 * المستودع والنسخة المثبّتة عالمياً — لذا `../../package.json` يشير إلى نفس
 * الملف الذي نشرته npm. أي نص ثابت ينحرف عن الإصدار الحقيقي ويجعل كل تقرير
 * خطأ من `BOB doctor` مضللاً.
 */
function readVersion(): string {
  try {
    const manifest = path.resolve(__dirname, "../../package.json");
    const parsed = JSON.parse(fs.readFileSync(manifest, "utf8")) as { version?: string };
    return parsed.version ?? "unknown";
  } catch {
    // فشل القراءة (ملف مفقود/JSON تالف) لا يجب أن يمنع تشغيل CLI؛ "unknown"
    // أفضل من انهيار كامل عند مجرد طباعة الإصدار.
    return "unknown";
  }
}

/**
 * تهيئة برنامج commander وتسجيل كل الأوامر ثم تحليل وسائط سطر الأوامر.
 * الدالة غير متزامنة تحسباً لأوامر مستقبلية تحتاج تهيئة، ويُلتقط أي خطأ
 * في المستدعي أدناه لطباعته والخروج برمز فشل.
 */
async function main() {
  // عرض البانر: رسالة ترحيب بصرية تميّز BOB عن أي أداة أخرى في الطرفية.
  console.log(
    chalk.cyan(
      figlet.textSync("BOB CLI", {
        font: "Standard",
        horizontalLayout: "default",
      })
    )
  );
  console.log(chalk.gray("A Cli based AI tool \n"));

  const program = new Command("Bob");

  // الإصدار يُقرأ ديناميكياً من package.json، والخيار -v/--version قياسي لدى commander.
  program.version(readVersion(), "-v, --version", "Print the BOB version");
  program.description("BOB — AI coding assistant with device-flow authentication");

  // تسجيل الأوامر: كل أمر كائن Command مستقل يملك خياراته ووصفه ومساعدته.
  program.addCommand(wakeUp);
  program.addCommand(history);
  program.addCommand(setup);
  program.addCommand(doctor);
  program.addCommand(login);
  program.addCommand(logout);
  program.addCommand(whoami);

  // السلوك الافتراضي عند تشغيل `BOB` بلا أمر: إظهار المساعدة بدل خطأ أو صمت.
  program.action(() => {
    program.help();
  });



  // parse() يقرأ process.argv وينفّذ الأمر المطابق (أو المساعدة الافتراضية).
  program.parse();
}

main().catch((error) => {
  // أي خطأ غير ملتقط من أي أمر يصل هنا: نطبعه بالأحمر ونخرج برمز 1 حتى تعرف
  // الطرفية/سكربتات CI أن العملية فشلت، بدل الخروج بالرمز 0 خطأً.
  console.error(chalk.red("Error running Bob CLI:"), error);
  process.exit(1);
});

