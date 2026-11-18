/**
 * أمر `BOB doctor` — الفحص الشامل لصحة بيئة BOB CLI.
 *
 * أهمية الملف: هذا أول ما يجرّبه المستخدم عند تعذّر الاتصال أو فشل الردود،
 * لأنه يمرّ على الطبقات بالترتيب — الإعدادات، خادم المصادقة، الجلسة، ثم مزوّد
 * الذكاء الاصطناعي — ويجمع الأخطاء بدل التوقف عند أول مشكلة. بهذا يعرف المستخدم
 * السبب الجذري (خادم متوقف، توكن منتهٍ، نموذج غير منزّل...) قبل الدخول في الدردشة.
 */

// chalk لتلوين التقرير، وCommand لتعريف أمر commander
import chalk from "chalk";
import { Command } from "commander";
import { intro, outro } from "@clack/prompts";
// resolveAIConfig يوحّد مصادر الإعداد (ملف المستخدم > متغيرات البيئة > الافتراضي)
import { resolveAIConfig } from "../../lib/user-config.js";
// نعيد استخدام ماسح النماذج من setup حتى لا يتكرر منطق قراءة مخازن Ollama
import { scanOllamaModelsFromDisk } from "./setup.js";
// دوال الجلسة نفسها التي يستخدمها login، لضمان تطابق قاعدة انتهاء الصلاحية
import { getStoredToken, isTokenExpired } from "../auth/login.js";

// رموز موحّدة لنتائج الفحوصات: ✓ نجاح، ✗ خطأ، ⚠ تحذير.
// توحيدها يجعل التقرير سهل المسح بالعين، ويعتمد عليه عدّادا failures/warnings.
const OK = chalk.green.bold(" ✓ ");
const BAD = chalk.red.bold(" ✗ ");
const WARN = chalk.yellow.bold(" ⚠ ");

/**
 * تنفيذ طلب HTTP مع مهلة قصوى، وإرجاع نتيجة موحّدة بدل رمي استثناء.
 *
 * السبب: doctor أداة تشخيص، فلا يجوز أن ينهار الفحص كله لأن خادماً واحداً
 * لا يستجيب. لذلك نميّز بين "تعذّر الوصول" (reachable=false) و"وصلنا لكن
 * الخادم أعاد خطأ" (reachable=true, ok=false) لنعطي رسالة دقيقة لكل حالة.
 * المهلة الافتراضية 6 ثوانٍ كي لا يتجمد الأمر في الشبكات البطيئة.
 */
async function fetchJson(url: string, options: RequestInit = {}, timeoutMs: number = 6000) {
  try {
    const res = await fetch(url, {
      ...options,
      // AbortSignal.timeout يلغي الطلب تلقائياً بعد المهلة المحددة
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { reachable: true, ok: res.ok, status: res.status, body: res };
  } catch {
    // فشل الشبكة أو انتهاء المهلة — نعيد حالة صريحة بدل الاستثناء
    return { reachable: false, ok: false, status: 0, body: null };
  }
}

/**
 * جسم الأمر: ينفّذ الفحوصات الأربعة بالتسلسل ويطبع تقريراً ختامياً.
 * لا يرمي استثناءات متعمّدة؛ كل فحص يسجّل نجاحه أو فشله ثم نكمل.
 */
async function doctorAction() {
  intro(chalk.cyan.bold("🩺 BOB Doctor — checking your setup"));

  // نقرأ الإعدادات المحلولة مرة واحدة ونعيد استخدامها في كل الفحوصات،
  // حتى تعكس الرسائل نفس القيم التي ستستخدمها أوامر الدردشة فعلياً.
  const cfg = await resolveAIConfig();
  // عدّادان منفصلان: الخطأ يمنع العمل، أما التحذير فيسمح بالمتابعة مع تنبيه
  let failures = 0;
  let warnings = 0;

  // دوال مختصرة تسجّل النتيجة وتحدّث العدّاد المقابل في مكان واحد
  const fail = (msg: string) => { console.log(BAD + msg); failures++; };
  const warn = (msg: string) => { console.log(WARN + msg); warnings++; };
  const ok = (msg: string) => console.log(OK + msg);

  // ── 1. الإعدادات ─────────────────────────────────────────────
  // نعرض القيم الفعلية بعد الدمج، لا ما هو مكتوب في ملف واحد فقط؛
  // هذا يكشف فوراً إن كان متغير بيئة قد تجاوز اختيار المستخدم.
  console.log(chalk.bold("\n1️⃣  Configuration"));
  console.log(`   provider: ${chalk.cyan(cfg.provider)}`);
  console.log(`   model:    ${chalk.cyan(cfg.model)}`);
  console.log(`   server:   ${chalk.cyan(cfg.serverUrl)}`);
  if (cfg.provider === "ollama") {
    console.log(`   ollama:   ${chalk.cyan(cfg.ollamaBaseUrl)}`);
  }

  // ── 2. خادم المصادقة ─────────────────────────────────────────
  // نزيل أي شرطة مائلة أخيرة قبل لصق المسار، وإلا صار العنوان //health
  // وقد يرفضه بعض الخوادم أو وسطاء الـ reverse proxy.
  console.log(chalk.bold("\n2️⃣  Auth server"));
  const base = cfg.serverUrl.replace(/\/+$/, "");
  const health = await fetchJson(`${base}/health`);
  if (health.ok) {
    ok(`API server is up at ${base}`);
  } else if (health.reachable) {
    // الخادم حيّ لكن نقطة /health غير موجودة: إصدار قديم من الخادم،
    // وهذه ليست مشكلة قاتلة لأن بقية المسارات قد تعمل.
    warn(`Server responds but /health not found (older build?) — ${base}`);
  } else {
    fail(`Cannot reach API server: ${base}`);
    console.log(chalk.gray("      → Start it locally: cd server && npm run dev"));
    console.log(chalk.gray("      → Or run 'BOB setup' and set the hosted server URL"));
  }

  // ── 3. الجلسة ────────────────────────────────────────────────
  // نفصل "لا يوجد توكن" (خطأ) عن "التوكن موجود لكنه منتهٍ" (تحذير)،
  // لأن الأول يعني عدم تسجيل الدخول أصلاً والثاني يحتاج تجديداً فقط.
  console.log(chalk.bold("\n3️⃣  Session"));
  const token = await getStoredToken();
  if (!token?.access_token) {
    fail("Not logged in — run 'BOB login'");
  } else if (await isTokenExpired(token)) {
    warn("Session expired — run 'BOB login' again");
  } else {
    ok("Valid session found");
  }

  // ── 4. مزوّد الذكاء الاصطناعي ────────────────────────────────
  // المنطق يختلف جذرياً حسب المزوّد: Ollama محلي نتحقق من خدمته ونماذجه،
  // أما السحابة فنتحقق من مفتاح API فقط (أو من وجوده إن لم تتوفر نقطة فحص).
  console.log(chalk.bold("\n4️⃣  AI provider"));

  if (cfg.provider === "ollama") {
    // نجرّب العنوان المضبوط أولاً، ثم 127.0.0.1: على Windows/Node قد يُحلّ
    // `localhost` إلى IPv6 ‏`::1` بينما Ollama يستمع على IPv4 فقط، فيبدو
    // الخادم متوقفاً رغم أنه يعمل. إعادة المحاولة تُنقذ هذه الحالة الشائعة.
    let reachableBase = cfg.ollamaBaseUrl;
    let ollama = await fetchJson(`${reachableBase.replace(/\/+$/, "")}/api/tags`);
    if (!ollama.ok && cfg.ollamaBaseUrl.includes("localhost")) {
      const alt = cfg.ollamaBaseUrl.replace("localhost", "127.0.0.1").replace(/\/+$/, "");
      const retry = await fetchJson(`${alt}/api/tags`);
      if (retry.ok) {
        // نحتفظ بالعنوان الذي نجح فعلاً لعرضه في التقرير
        ollama = retry;
        reachableBase = alt;
      }
    }
    if (ollama.ok && ollama.body) {
      try {
        const data: any = await ollama.body.json();
        const models = (data.models || []).map((m: any) => m.name);
        if (models.length === 0) {
          warn("Ollama is running but has NO models — run: ollama pull llama3.2");
        } else if (models.some((m: string) => m.startsWith(cfg.model))) {
          // نستخدم startsWith لأن أسماء Ollama تحمل لاحقة tag (مثل llama3.2:latest)،
          // فالمطابقة التامة كانت ستفشل رغم أن النموذج منزّل بالفعل.
          ok(`Ollama running at ${reachableBase} — model "${cfg.model}" found`);
        } else {
          warn(`Ollama running, but model "${cfg.model}" is not installed`);
          console.log(chalk.gray(`      → installed: ${models.join(", ")}`));
          console.log(chalk.gray(`      → run: ollama pull ${cfg.model}`));
        }
      } catch {
        // استجابة غير JSON: قد يكون العنوان يخص خدمة أخرى على المنفذ نفسه
        warn(`Ollama running but returned unexpected data at ${reachableBase}`);
      }
    } else {
      fail(`Cannot reach Ollama at ${reachableBase}`);
      console.log(chalk.gray("      → install: https://ollama.com/download"));
      console.log(chalk.gray("      → start the Ollama app or run: ollama serve"));
      console.log(chalk.gray("      → then run: ollama pull llama3.2"));
      // حتى مع توقف الخادم، النماذج المنزّلة موجودة على القرص — نعرضها
      // ليعرف المستخدم ما سيكون متاحاً فور تشغيل Ollama، ويستبعد مشكلة النموذج.
      const onDisk = await scanOllamaModelsFromDisk();
      if (onDisk.length > 0) {
        console.log(
          chalk.gray(
            `      → installed on disk: ${onDisk.map((m) => m.id).join(", ")}`
          )
        );
      }
    }
  } else {
    // المزوّدون السحابيون — نتحقق من المفتاح بطلب خفيف بدل انتظار أول رسالة،
    // لأن الخطأ المبكر هنا أرخص بكثير من فشل الدردشة لاحقاً برسالة غامضة.
    if (!cfg.apiKey) {
      fail(`No API key configured for "${cfg.provider}" — run 'BOB setup'`);
    } else if (cfg.provider === "google") {
      // نقطة /models مجانية وخفيفة وتصلح كاختبار صلاحية للمفتاح
      const g = await fetchJson(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${cfg.apiKey}`
      );
      if (g.ok) ok("Google Gemini API key is valid");
      else if (g.reachable) {
        fail(`Google rejected the API key (HTTP ${g.status})`);
        console.log(chalk.gray("      → check the key at https://aistudio.google.com/apikey"));
      } else {
        fail("No internet connection to generativelanguage.googleapis.com");
      }
    } else if (cfg.provider === "openai") {
      const o = await fetchJson("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
      });
      if (o.ok) ok("OpenAI API key is valid");
      else if (o.reachable) {
        fail(`OpenAI rejected the API key (HTTP ${o.status})`);
      } else {
        fail("No internet connection to api.openai.com");
      }
    } else if (cfg.provider === "anthropic") {
      // Anthropic لا توفر نقطة فحص رخيصة للمفتاح — نتحقق من وجوده وشكله فقط
      // ونؤجل التحقق الكامل إلى أول رسالة، لأن أي طلب آخر قد يستهلك رصيداً.
      ok(`Anthropic key present (starts with ${cfg.apiKey.slice(0, 7)}…)`);
      console.log(chalk.gray("      → full verification happens on your first message"));
    }
  }

  // ── الملخص ───────────────────────────────────────────────────
  // التقرير النهائي يعتمد على العدّادات لا على آخر فحص، حتى تظهر الصورة كاملة.
  console.log(chalk.bold("\n📋 Summary"));
  if (failures === 0 && warnings === 0) {
    outro(chalk.green.bold("✅ Everything is connected — you're good to go!"));
  } else {
    console.log(
      chalk.yellow(`   ${failures} error(s), ${warnings} warning(s)`) +
        chalk.gray("  — fix the ✗ items above, then run 'BOB doctor' again")
    );
    outro(chalk.cyan("Run 'BOB setup' to change provider/server settings"));
  }
}

// تسجيل الأمر في commander. الوصف ونصه يظهران في `BOB --help`،
// لذلك نبقيهما بالإنجليزية مثل بقية أوامر CLI.
export const doctor = new Command("doctor")
  .description("Check connections: auth server, session and AI provider")
  .action(doctorAction);
