/**
 * أمر `BOB setup` — معالج الإعداد الأول لبيئة BOB CLI.
 *
 * أهمية الملف: هو نقطة الدخول التي تحوّل CLI "بارداً" إلى أداة قابلة للاستخدام،
 * عبر اختيار مزوّد الذكاء الاصطناعي وإدخال مفتاحه/عنوان Ollama ثم اختيار
 * النموذج وحفظ الكل في ملف إعداد المستخدم. وُضع هنا أيضاً منطق اكتشاف نماذج
 * Ollama (عبر الشبكة أو من القرص) لأنه أول ما يحتاجه الإعداد، ولأن أوامر أخرى
 * مثل `doctor` تعيد استخدام الدوال المصدّرة من هذا الملف.
 */

// chalk لتلوين المخرجات، وCommand لتعريف أمر commander
import chalk from "chalk";
import { Command } from "commander";
// مكوّنات clack: intro/outro للإطار، select للقوائم، text/password للإدخال
import { intro, outro, select, text, password, isCancel, cancel } from "@clack/prompts";
// homedir للوصول إلى ~/.ollama، وreaddir لقراءة مجلدات النماذج
import { homedir } from "node:os";
import { readdir } from "node:fs/promises";
// spawn لتشغيل `ollama pull` مع إظهار شريط التقدم الخاص بـ Ollama
import { spawn } from "node:child_process";
import path from "node:path";
// إعدادات المستخدم المشتركة: قائمة المزوّدين، مسار الملف، القراءة/الكتابة، والدقة
import {
  AI_PROVIDERS,
  CONFIG_FILE,
  readUserConfig,
  writeUserConfig,
  resolveAIConfig,
} from "../../lib/user-config.js";

// اقتراحات نماذج منسّقة يدوياً لكل مزوّد سحابي. الهدف ليس حصر الخيارات
// بل تقليل الأخطاء المطبعية ومنح المستخدم خيارات معقولة فوراً؛ يمكن دائماً
// كتابة اسم نموذج آخر يدوياً من خيار "Other".
const MODEL_SUGGESTIONS: Record<string, string[]> = {
  google: [
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-flash-latest",
  ],
  openai: [
    "gpt-4o-mini",
    "gpt-4o",
    "gpt-4.1",
    "gpt-4.1-mini",
    "o4-mini",
  ],
  anthropic: [
    "claude-haiku-4-5",
    "claude-sonnet-4-5",
    "claude-opus-4-1",
  ],
  ollama: ["llama3.2", "qwen2.5:7b", "deepseek-r1", "mistral", "gemma2"],
};

/**
 * سؤال خدمة Ollama عن النماذج المنزّلة فعلاً على الجهاز.
 *
 * نحاول العنوان كما أدخله المستخدم، ثم نعيد المحاولة بـ `127.0.0.1` إذا كتب
 * `localhost` — على Windows/Node قد يُحلّ `localhost` إلى IPv6 ‏`::1` بينما
 * Ollama يستمع على IPv4 فقط، ما جعل الإعداد يبلّغ "Can't reach Ollama" رغم
 * أن التطبيق يعمل. هذا الفرق هو سبب وجود قائمة المرشّحين.
 *
 * نعيد قائمة النماذج مع عنوان الأساس الذي استجاب فعلاً (كي نحفظ النسخة
 * القابلة للوصول ونستخدمها في نداءات الدردشة اللاحقة).
 */
async function fetchOllamaModels(
  baseUrl: string
): Promise<{ models: Array<{ id: string; size: string | null }>; baseUrl: string } | null> {
  const candidates: string[] = [];
  // إزالة الشرطة المائلة الأخيرة تمنع المسار المزدوج //api/tags
  const normalized = baseUrl.replace(/\/+$/, "");
  candidates.push(normalized);
  try {
    const url = new URL(normalized);
    if (url.hostname === "localhost") {
      // نفس المنفذ والمسار، لكن عبر IPv4 الصريح
      url.hostname = "127.0.0.1";
      candidates.push(url.toString().replace(/\/+$/, ""));
    }
  } catch {
    // عنوان غير صالح للتحليل — نجرّبه كما هو فقط.
  }

  for (const candidate of candidates) {
    try {
      const res = await fetch(`${candidate}/api/tags`, {
        // مهلة قصيرة: الإعداد تفاعلي ولا يجب أن يبدو معلقاً
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      const data: any = await res.json();
      const models = (data.models || []).map((m: any) => ({
        id: m.name,
        // Ollama يعيد الحجم بالبايت؛ نحوله إلى GB لتقريب الصورة للمستخدم
        size: m.size ? `${(m.size / 1e9).toFixed(1)}GB` : null,
      }));
      // أول مرشّح يستجيب بنجاح يكفي — لا داعي لإكمال الباقي
      return { models, baseUrl: candidate };
    } catch {
      // فشل شبكة/مهلة لهذا المرشّح — ننتقل إلى التالي
      continue;
    }
  }
  // لا مرشّح استجاب: الخدمة متوقفة أو العنوان خاطئ
  return null;
}

/**
 * منتقي النموذج — يعرض قائمة قابلة للاختيار (مع إدراك النماذج المنزّلة
 * في حالة Ollama) إضافة إلى خيار الإدخال اليدوي.
 *
 * السبب: النماذج تتغير باستمرار، والقائمة الثابتة تتقادم؛ لذا القائمة
 * اقتراحات فقط، وخيار "Other" يضمن ألا نحبس المستخدم في خيارات قديمة.
 * كما أن عرض المنزّل فعلاً يمنع اختيار اسم غير موجود على القرص.
 */
async function pickModel(message: string, defaultModel: string, providerId: string, installedModels: Array<{ id: string; size: string | null }> | null = null) {
  // قيمة حارسة (sentinel) لا تصلح أن تكون اسم نموذج حقيقي، لتحديد الإدخال اليدوي
  const customOption = {
    value: "__custom__",
    label: "✏️  Other — type it manually",
    hint: "e.g. right after 'ollama pull <model>'",
  };

  const list =
    installedModels && installedModels.length > 0
      ? [
          // عند توفر نماذج Ollama المنزّلة نعرضها هي فقط: هذه هي الخيارات
          // التي ستنجح فوراً، ونرفق الحجم ليعرف المستخدم تكلفة الاختيار.
          ...installedModels.map((m) => ({
            value: m.id,
            label: m.id,
            hint: m.size ? `${m.size} installed` : "installed",
          })),
          customOption,
        ]
      : [
          // وإلا نعرض اقتراحات المزوّد، أو قائمة فارغة إن لم توجد اقتراحات
          ...(MODEL_SUGGESTIONS[providerId] || []).map((m) => ({ value: m, label: m })),
          customOption,
        ];

  const chosen = await select({
    message,
    initialValue: defaultModel,
    options: list,
  });

  if (isCancel(chosen)) return { cancelled: true, value: "" };
  if (chosen !== "__custom__") return { cancelled: false, value: String(chosen) };

  // إدخال يدوي: نعرض النموذج الحالي كقيمة مبدئية لتسهيل الإبقاء عليه،
  // وtrim يمنع مسافات نسخ/لصق من إفساد اسم النموذج.
  const typed = await text({
    message: "Model name:",
    placeholder: defaultModel,
    initialValue: defaultModel,
  });
  if (isCancel(typed)) return { cancelled: true, value: "" };
  return { cancelled: false, value: String(typed || defaultModel).trim() };
}

/**
 * خطة بديلة (offline): قراءة النماذج التي نزّلها Ollama مسبقاً من مجلد
 * manifests ‏(`~/.ollama/models/manifests`). تعمل حتى عندما لا يكون خادم
 * Ollama قيد التشغيل، كي يظل `BOB setup` قادراً على تقديم نماذج المستخدم
 * المنزّلة كخيارات بدل إجباره على كتابة الاسم يدوياً.
 */
export async function scanOllamaModelsFromDisk(): Promise<
  Array<{ id: string; size: string | null }>
> {
  const manifestsDir = path.join(homedir(), ".ollama", "models", "manifests");
  const models: Array<{ id: string; size: string | null }> = [];
  try {
    // البنية: manifests/<registry>/<namespace>/<model>/<tag> — مرآة للسجل.
    // نماذج "library" هي الرسمية، وتُعرض بصيغة "model:tag" تماماً كما
    // يعرضها `ollama list`، بينما تحتفظ السجلات الأخرى بالبادئة namespace/.
    const registries = await readdir(manifestsDir, { withFileTypes: true });
    // نستبعد الملفات ونبقي المجلدات فقط في كل مستوى، لأن أي ملف عرضي
    // (مثل README أو ملف قفل) ليس نموذجاً ولو مررناه لأفسد القائمة.
    for (const reg of registries.filter((r) => r.isDirectory())) {
      const regDir = path.join(manifestsDir, reg.name);
      const namespaces = await readdir(regDir, { withFileTypes: true });
      for (const ns of namespaces.filter((n) => n.isDirectory())) {
        const nsDir = path.join(regDir, ns.name);
        const modelDirs = await readdir(nsDir, { withFileTypes: true });
        for (const model of modelDirs.filter((m) => m.isDirectory())) {
          // كل ملف داخل مجلد النموذج يمثل tag (مثل latest أو 7b)
          const tags = await readdir(path.join(nsDir, model.name));
          for (const tag of tags) {
            const id =
              ns.name === "library"
                ? `${model.name}:${tag}`
                : `${ns.name}/${model.name}:${tag}`;
            // الحجم غير متاح من manifests؛ نتركه null ونكتفي بالاسم
            models.push({ id, size: null });
          }
        }
      }
    }
  } catch {
    // لا يوجد تثبيت Ollama (أو لا نماذج بعد) — نعيد قائمة فارغة.
  }
  return models;
}

/**
 * تشغيل `ollama pull <model>` في المقدمة كي يرى المستخدم شريط التقدم
 * الخاص بـ Ollama نفسه (لا نعيد رسمه بأنفسنا). `shell: true` مطلوب على
 * Windows كي يجد PATH ملف `ollama.exe`/`ollama.cmd` بنفس طريقة cmd.
 *
 * نعيد boolean بدل رمي استثناء: فشل التنزيل حالة متوقعة (شبكة/اسم خاطئ)
 * ويجب أن يكمل الإعداد ويحفظ بقية الإعدادات على أي حال.
 */
function pullOllamaModel(model: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("ollama", ["pull", model], {
      // inherit يجعل مخرجات Ollama تظهر مباشرة في طرفية المستخدم
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    // فشل تشغيل العملية نفسها (الأمر غير موجود مثلاً)
    child.on("error", () => resolve(false));
    // نجاح العملية يتحدد بكود الخروج 0
    child.on("close", (code) => resolve(code === 0));
  });
}

/**
 * جسم الأمر: معالج تفاعلي متعدد الخطوات يحفظ إعداداً واحداً متماسكاً
 * في نهاية المسار. كل خطوة تُلغي العملية بأمان عند Ctrl+C بدل حفظ جزئي.
 */
async function setupAction() {
  intro(chalk.cyan.bold("⚙️  BOB Setup"));

  // نقرأ الإعداد الحالي أولاً كي تكون كل خطوة "تعديلاً" لا "إدخالاً من
  // الصفر": القيم السابقة تظهر كقيم مبدئية، فيسهل تغيير إعداد واحد فقط.
  const current = await readUserConfig();

  // 1. اختيار مزوّد الذكاء الاصطناعي
  // Google هو الافتراضي لأنه يملك طبقة مجانية، فينجح الإعداد بلا تكلفة.
  const providerId = await select({
    message: "Which AI provider do you want to use?",
    initialValue:
      current.aiProvider ||
      AI_PROVIDERS.find((p) => p.id === "google")?.id,
    options: AI_PROVIDERS.map((p) => ({
      value: p.id,
      label: p.label,
      hint: p.keyHint,
    })),
  });

  if (isCancel(providerId)) {
    cancel("Setup cancelled.");
    return;
  }

  const selectedProviderId = String(providerId);
  // fallback إلى أول مزوّد يضمن ألا ينكسر الكود لو أُزيل مزوّد من القائمة
  const providerMeta = AI_PROVIDERS.find((p) => p.id === selectedProviderId) || AI_PROVIDERS[0];
  const currentModel = current.model || providerMeta.defaultModel;

  // القيم التراكمية التي ستُحفظ في النهاية؛ نبدأ من الإعداد الحالي
  // كي لا نفقد مفتاحاً أو عنواناً لم يعدّله المستخدم في هذه الجلسة.
  let apiKey = current.apiKey || "";
  let ollamaBaseUrl: string | undefined;
  let installedModels: Array<{ id: string; size: string | null }> | null = null;

  // 2. مدخلات خاصة بكل مزوّد
  if (selectedProviderId === "ollama") {
    // Ollama يعمل محلياً — نسأل عن عنوانه أولاً كي نستطيع عرض النماذج
    // المنزّلة فعلاً بدل تخمينها. العنوان الافتراضي هو منفذ Ollama القياسي.
    const url = await text({
      message: "Ollama base URL:",
      placeholder: current.ollamaBaseUrl || "http://localhost:11434",
      initialValue: current.ollamaBaseUrl || "http://localhost:11434",
    });
    if (isCancel(url)) {
      cancel("Setup cancelled.");
      return;
    }
    ollamaBaseUrl = String(url).trim();

    // استيراد ديناميكي للمؤشر: لا نحتاجه في المسار السحابي، وتأجيله
    // يقلّل زمن بدء الأمر قليلاً.
    const { default: spinnerFactory } = await import("yocto-spinner");
    const s = spinnerFactory({ text: "Checking installed models..." }).start();
    const ollamaResult = await fetchOllamaModels(ollamaBaseUrl);
    if (ollamaResult) {
      // نستخدم النسخة التي استجابت فعلاً (مثل 127.0.0.1) كي تعيد نداءات
      // الدردشة اللاحقة استخدام عنوان يمكن الوصول إليه، لا عنوان فشل.
      ollamaBaseUrl = ollamaResult.baseUrl;
      installedModels = ollamaResult.models;
      s.success(
        installedModels.length > 0
          ? `Found ${installedModels.length} installed model(s)`
          : "Ollama is running but has no models yet"
      );
      if (installedModels.length === 0) {
        console.log(
          chalk.gray("   Run: ollama pull llama3.2   then re-run BOB setup")
        );
      }
    } else {
      // الخادم غير قابل للوصول — نتراجع إلى قراءة ما نزّله Ollama مسبقاً
      // من القرص، كي تظل نماذج المستخدم قابلة للاختيار ولا يُجبر على الكتابة.
      const onDisk = await scanOllamaModelsFromDisk();
      if (onDisk.length > 0) {
        installedModels = onDisk;
        // نوقف المؤشر لأننا سنطبع تحذيراً بدل رسالة نجاح
        s.stop();
        console.log(
          chalk.yellow(
            `⚠  Ollama not reachable — found ${onDisk.length} model(s) installed on disk`
          )
        );
        console.log(
          chalk.gray("   Picking from the list below works — it's used once Ollama is running.")
        );
      } else {
        s.error("Can't reach Ollama — you can still type the model name manually");
        console.log(chalk.gray(`   Tried: ${ollamaBaseUrl}`));
        console.log(chalk.gray("   Fixes:"));
        console.log(chalk.gray("   • Start the Ollama desktop app, or run:  ollama serve"));
        console.log(chalk.gray("   • Check it's installed:  ollama list"));
        console.log(chalk.gray(`   • Default address is http://127.0.0.1:11434 (OLLAMA_BASE_URL)`));
      }
    }
  } else {
    // المزوّدون السحابيون يحتاجون مفتاح API. نستخدم password كي لا يظهر
    // المفتاح على الشاشة أو في سجل الطرفية أثناء الكتابة أو المشاركة.
    const key = await password({
      message: `Enter your ${providerMeta.id} API key:`,
      // رفض القيمة الفارغة/المسافات فقط، وتوضيح السبب للمستخدم فوراً
      validate: (value) =>
        value && value.trim().length > 0
          ? undefined
          : "API key is required",
    });

    if (isCancel(key)) {
      cancel("Setup cancelled.");
      return;
    }
    // trim ضروري لأن لصق المفاتيح غالباً يجلب مسافة أو سطراً جديداً
    apiKey = String(key).trim();
  }

  // 3. اختيار النموذج
  const picked = await pickModel(
    "Which model should BOB use?",
    currentModel,
    selectedProviderId,
    selectedProviderId === "ollama" ? installedModels : null
  );

  if (picked.cancelled) {
    cancel("Setup cancelled.");
    return;
  }
  const model = picked.value;

  // Ollama: النموذج المختار غير موجود على هذا الجهاز (ليس في قائمة المنزّل،
  // وهذا يغطي أيضاً الأسماء المكتوبة يدوياً أو المقترحة) — نعرض تنزيله الآن.
  if (
    selectedProviderId === "ollama" &&
    !installedModels?.some((m) => m.id === model)
  ) {
    const install = await select({
      message: `"${model}" isn't downloaded on this machine. What would you like to do?`,
      options: [
        {
          value: "pull",
          label: "⬇️  Download it now",
          hint: "runs: ollama pull " + model,
        },
        {
          value: "how",
          label: "📖 Show me how to get it",
        },
        {
          value: "skip",
          label: "⏭  Save it anyway — I'll download later",
        },
      ],
    });

    if (isCancel(install)) {
      cancel("Setup cancelled.");
      return;
    }

    if (install === "pull") {
      // نمرّر العملية إلى Ollama نفسه بدل تنزيل الملفات بأنفسنا، لأن Ollama
      // يعرف التحقق من الطبقات والاستئناف ويظهر تقدماً دقيقاً للمستخدم.
      console.log(chalk.gray(`\nRunning: ollama pull ${model}  (you'll see the download progress)\n`));
      const ok = await pullOllamaModel(model);
      if (ok) {
        console.log(chalk.green(`\n✅ ${model} is ready to use.`));
        // نحدّث قائمة المنزّل كي تعكس النموذج الجديد، وأيضاً نلتقط عنواناً
        // قابلاً للوصول إن كان الإعداد السابق يستخدم localhost المتعثر.
        const refreshed = await fetchOllamaModels(
          ollamaBaseUrl || "http://127.0.0.1:11434"
        );
        if (refreshed) {
          installedModels = refreshed.models;
          ollamaBaseUrl = refreshed.baseUrl;
        }
      } else {
        console.log(chalk.red(`\n❌ Couldn't download ${model}.`));
        console.log(chalk.gray("   • Is Ollama installed? Get it from https://ollama.com/download"));
        console.log(chalk.gray("   • Or run it yourself in a terminal:  ollama pull " + model));
      }
    } else if (install === "how") {
      // تعليمات فقط — لا نغيّر شيئاً، والمستخدم يقرر متى ينزّل
      console.log(chalk.cyan(`\n📖 How to get "${model}":`));
      console.log(chalk.gray("   1. Install Ollama (if you haven't):  https://ollama.com/download"));
      console.log(chalk.gray("   2. Open a new terminal and run:"));
      console.log(chalk.white.bold(`        ollama pull ${model}`));
      console.log(chalk.gray("   3. Check it downloaded:  ollama list"));
      console.log(chalk.gray("   Model sizes vary (1GB–40GB+); smaller tags like ':1b' download faster."));
      // نقتطع اسم العائلة قبل ':' لأن صفحة المكتبة لا تعرف tags
      console.log(chalk.gray(`   Tip: browse available models at https://ollama.com/library/${model.split(":")[0]}\n`));
    }
    // "skip": نكمل ونحفظ الإعداد كما هو.
  }

  // 4. عنوان خادم المصادقة
  // نقرأ الإعداد المحلول (لا الخام) ليعكس الأولوية الصحيحة ويعرض الافتراضي
  // نفسه الذي ستستخدمه أوامر الدردشة.
  const resolved = await resolveAIConfig();
  const serverUrl = await text({
    message: "Auth server URL (where BOB logs in):",
    placeholder: resolved.serverUrl,
    initialValue: resolved.serverUrl,
  });

  if (isCancel(serverUrl)) {
    cancel("Setup cancelled.");
    return;
  }

  // حفظ كل شيء — نبني كائناً صغيراً يحتوي فقط المفاتيح ذات المعنى،
  // لأن إرسال قيم فارغة كان سيمسح إعدادات سابقة صالحة.
  const configToSave: Record<string, any> = {
    aiProvider: selectedProviderId,
    model,
    serverUrl: String(serverUrl).trim(),
  };
  // مفتاح API يُحفظ للمزوّدين السحابيين فقط؛ Ollama لا يحتاج مفتاحاً
  if (providerMeta.envKey) configToSave.apiKey = apiKey;
  // عنوان Ollama يُحفظ فقط إن اختير Ollama، وإلا بقي إعداد قديم بلا معنى
  if (ollamaBaseUrl) configToSave.ollamaBaseUrl = ollamaBaseUrl;

  // writeUserConfig تدمج مع الملف الحالي ولا تستبدله بالكامل
  await writeUserConfig(configToSave);

  // الملخص: نعرض ما حُفظ فعلاً لا ما أُدخل، كي يكتشف المستخدم فوراً أي قيمة
  // لم تُحفظ (مثل مفتاح مزوّد لا يستخدمه). المفتاح يُقنّع بنقاط ولا يُطبع.
  const summary = [
    // نقصّ عند " (" لنعرض الاسم التجاري فقط دون شرح الطبقة المجانية
    `${chalk.bold("Provider:")}  ${providerMeta.label.split(" (")[0]}`,
    `${chalk.bold("Model:")}     ${configToSave.model}`,
    selectedProviderId === "ollama"
      ? `${chalk.bold("Ollama:")}    ${ollamaBaseUrl}`
      // سقف 20 نقطة يمنع سطراً طويلاً جداً مع المفاتيح الطويلة
      : `${chalk.bold("API Key:")}   ${"•".repeat(Math.min(apiKey.length, 20))}`,
    `${chalk.bold("Server:")}    ${configToSave.serverUrl}`,
    "",
    // إظهار المسار يساعد المستخدم على النسخ الاحتياطي أو تصحيح الملف يدوياً
    chalk.gray(`Saved to: ${CONFIG_FILE}`),
  ].join("\n");

  console.log(
    "\n" +
      chalk.green.bold("✅ Configuration saved!\n\n") +
      summary +
      "\n"
  );

  // نوجّه المستخدم إلى خطوة التحقق التالية بدل تركه يخمّن ما يفعله الآن
  outro(chalk.cyan("Verify with 'BOB doctor', then run 'BOB up' 🚀"));
}

// تسجيل الأمر؛ هذا هو المسار الذي يظهر في `BOB --help` عند أول استخدام
export const setup = new Command("setup")
  .description("Configure your AI provider, API key and server (first-run setup)")
  .action(setupAction);
