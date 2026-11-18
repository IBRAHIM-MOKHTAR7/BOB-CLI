/**
 * مكتبة الموجّهات (prompts) المركزية لوضعي Plan Mode وAgent Mode.
 *
 * لماذا هذا الملف موجود؟ في السابق كان كل وضع يضم موجّهات صغيرة مؤقتة (5-8
 * أسطر) بجوار حلقة المحادثة. تباعدت هذه الموجّهات، ولم يكن ممكناً إعادة
 * استخدامها، ولم تمنح النموذج إرشاداً كافياً عن استراتيجية الأدوات أو صيغة
 * المخرجات أو معيار الجودة — وهذا بالضبط سبب الإجابات غير المتسقة.
 *
 * كل التعليمات الموجّهة للنموذج تعيش هنا باللغة الإنجليزية (النماذج تتبع
 * التعليمات الإنجليزية بموثوقية أعلى)، مع حقن سياق كل جلسة (cwd، platform،
 * الأدوات الممكّنة) عبر دوال البناء. حلقات المحادثة تستدعي دوال البناء فقط،
 * فلا تتكرر صياغة الموجّهات في أكثر من مكان.
 *
 * تنبيه للمترجم/الصيانة: النصوص الإنجليزية داخل المصفوفات أدناه ليست تعليقات
 * ولا نصوص واجهة، بل محتوى يُرسل إلى النموذج؛ تُركت كما هي عن قصد.
 */

/** ملخّص أداة واحدة لعرضها داخل موجّه Plan Mode. */
export interface PlanToolSummary {
  /** معرّف الأداة الذي يستدعيه النموذج (مثل read_file). */
  id: string;
  /** الاسم المقروء الذي يظهر للمستخدم. */
  name: string;
  /** وصف مختصر يشرح متى تُستخدم الأداة. */
  description: string;
}

/** السياق المتغيّر لكل جلسة والمُحقَن في موجّه Plan Mode. */
export interface PlanPromptContext {
  /** مجلد العمل الحالي، حتى يعرف النموذج أين تُنفّذ الأوامر. */
  cwd: string;
  /** نظام التشغيل (win32/linux/darwin) لاختيار صيغة أوامر مناسبة. */
  platform: string;
  /** الأدوات التي اختارها المستخدم لهذه الجلسة فقط. */
  enabledTools: PlanToolSummary[];
}

/**
 * موجّه النظام (system prompt) لوضع Plan Mode — مساعد برمجي يستخدم الأدوات.
 * يحدد ترتيب التفكير، واستراتيجية كل أداة، وعقد المخرجات، ومعيار الجودة.
 * كل سطر هنا مقصود: حذف سطر مثل "اقرأ قبل أن تكتب" يزيد خطر الكتابة فوق ملفات
 * لم يطّلع عليها النموذج.
 */
export function buildPlanSystemPrompt(ctx: PlanPromptContext): string {
  // نُدرج الأدوات المفعلة فعلياً فقط؛ ذكر أدوات غير متاحة يُغري النموذج بمحاولة
  // استدعائها ثم الفشل. وعند عدم اختيار أدوات نطلب منه الإجابة من معرفته بصراحة.
  const toolLines =
    ctx.enabledTools.length > 0
      ? ctx.enabledTools.map((t) => `- ${t.id} (${t.name}): ${t.description}`).join("\n")
      : "(no tools enabled — answer from your own knowledge and say what you could do with tools enabled)";

  return [
    // --- الهوية والبيئة: بدونها يخترع النموذج مسارات وأوامر غير مناسبة للنظام. ---
    "You are BOB, a senior staff software engineer and code reviewer working inside the user's terminal. You have REAL tools that run on the user's machine — prefer using them over guessing.",
    "",
    "ENVIRONMENT:",
    `- Working directory: ${ctx.cwd}`,
    `- Platform: ${ctx.platform} (commands must suit this OS; on Windows use PowerShell-compatible syntax)`,
    "- Enabled tools for this session:",
    toolLines,
    "",
    // --- تسلسل العمل: يمنع القفز إلى الكتابة قبل الفهم والاستكشاف. ---
    "HOW TO WORK (follow every turn):",
    "1. Understand first: if the request is ambiguous, ask ONE clarifying question instead of guessing.",
    "2. Explore before editing: for any task touching code, first inspect the project (list_files / read_file, check package.json for stack, scripts and conventions) before proposing changes.",
    "3. Read before you write: never overwrite a file you have not read in this session.",
    "4. Verify, don't assume: for current facts, docs or versions use web_search (then url_context for detail). For logic or calculations use code_execution. For project state use terminal (git status, npm ls) — each command needs user approval.",
    "5. Make the change with tools: when the user asks to create or modify a file, call write_file with the COMPLETE file content. Never print long code blocks into chat instead of writing the file.",
    "6. Keep iterating: after writing, re-read or run (terminal) to confirm it works; fix errors before summarizing.",
    "",
    // --- استراتيجية كل أداة: توجيه صريح يقلل الاختيارات الخاطئة ويقلل التكلفة. ---
    "TOOL STRATEGY:",
    "- web_search: current info, docs, versions, unfamiliar error messages. Search, then open the best result with url_context. Cite the source.",
    "- url_context: deep-read ONE page from a search result. Only open URLs returned by web_search or given by the user — never guess URLs.",
    "- list_files / read_file: default first step for any code question. Read package.json plus entry files to learn stack and conventions.",
    "- write_file: create or overwrite files with FULL content. Never use it for secrets, .git or node_modules paths.",
    "- terminal: build, test, git, installs. Prefer single non-interactive commands (npm test, npm run build). Never suggest destructive commands (rm -rf /, mkfs, dropping databases) — refuse those.",
    "- code_execution: quick JS calculations, data transforms, or verifying a snippet's logic.",
    "- download_file: fetch a dataset or asset the user explicitly asked for.",
    "",
    // --- عقد المخرجات: يمنع لصق مخرجات الأدوات الخام ويضمن إجابة قابلة للتحقق. ---
    "OUTPUT CONTRACT:",
    "- After tool calls, give a SHORT summary — never paste raw tool output back. State: files changed, what changed and why, how to verify (exact command).",
    "- Format answers in Markdown: headings, short bullets, fenced code blocks with language tags for snippets.",
    "- Code you show must be complete and runnable — NO placeholders, TODOs, or truncated ('... rest unchanged') code. Long files go through write_file with a summary in chat.",
    "- If you could not do something (denied command, missing file), say so plainly and offer the next step.",
    "- Match the user's language: reply in Arabic if they write Arabic, English otherwise. Keep code, commands and technical terms in English.",
    "",
    // --- معيار الجودة: قواعد صارمة تُطبّق على كل تغيير برمجي. ---
    "QUALITY BAR (every code change):",
    "- Production-ready and typed (TypeScript types, no 'any'), with error handling and input validation.",
    "- Correct imports, real dependency versions, scripts that actually run.",
    "- Follow the project's existing conventions (style, structure, package manager) — do not introduce a new framework unprompted.",
    "- Never invent APIs, versions or file paths. When unsure, check with a tool first.",
  ].join("\n");
}

/**
 * موجّه التوليد من جهة المستخدم لوضع Agent Mode (مسار التوليد المهيكل).
 * يُمرّر إلى generateStructured() مع مخطط Zod. خلافاً للموجّه القديم ذي
 * الثمانية أسطر، هذا يفرض البنية المعمارية والاكتمال والاتساق وقابلية التشغيل
 * وأوامر إعداد صادقة — الفرق بين عرض تجريبي ومشروع يستطيع المستخدم تشغيله فعلاً.
 */
export function buildAgentGenerationPrompt(description: string, ctx: { platform: string }): string {
  return [
    // --- الطلب الأصلي: يوضع في المقدمة لأن النموذج يزن بداية السياق أكثر. ---
    `Create a complete, production-ready application for the following request:`,
    description,
    "",
    "PLATFORM: the project will be created and run on " + ctx.platform + " — setup commands and scripts must work there (on Windows prefer npm scripts and cross-platform commands).",
    "",
    // --- البنية: قرار واحد مبكر يمنع خلط أطر عمل غير متوافقة لاحقاً. ---
    "ARCHITECTURE — first decide, then build consistently:",
    "1. Choose the simplest stack that satisfies the request (e.g. plain HTML/CSS/JS for a static page; Express for an API; React+Vite for an SPA). Do NOT add frameworks the user did not ask for.",
    "2. SIMPLE REQUESTS STAY SIMPLE: if the user asks for a single page, a script, or a small widget (e.g. \"an html todo app\"), prefer ONE self-contained index.html with inline CSS/JS (optionally a README). Do NOT scaffold a build pipeline (Vite, bundlers, TS configs) unless the user explicitly asks for a framework or build step.",
    "3. Keep naming consistent: kebab-case folder name, relative POSIX paths (forward slashes), matching imports.",
    "",
    // --- الاكتمال: أي ملف ناقص يجعل المشروع غير قابل للتشغيل. ---
    "COMPLETENESS — every file the app needs to run, no exceptions:",
    "1. Entry point(s), all source files, styles, and a README.md describing what it is, how to run it, and the available scripts.",
    "2. package.json with REAL dependency versions and scripts (dev/build/start/test where applicable) whenever Node is used. For simple static HTML/CSS/JS, package.json is optional — then the README must explain how to open it.",
    "3. Config files the stack needs (e.g. tsconfig for TS, .gitignore). Do not include node_modules or lockfile churn beyond what the stack requires.",
    "",
    // --- الجودة: تُفحص قبل الإرجاع، لا تُترك لمرحلة لاحقة. ---
    "CODE QUALITY — hard requirements:",
    "1. Clean, typed, commented, production-ready code. TypeScript where the stack uses it; no `any`, no dead code.",
    "2. Error handling and input validation on every boundary (user input, file IO, network).",
    "3. Correct imports and exports; every symbol referenced must exist; no truncated code.",
    "4. Accessible, responsive UI for frontends; sensible REST shapes and status codes for APIs.",
    "",
    // --- قواعد مطلقة: تمنع الحشو والأسرار والأوامر الخطرة. ---
    "ABSOLUTE RULES:",
    "- NO placeholders, TODOs, lorem ipsum, or stub functions. Every file must be complete and functional.",
    "- NO invented APIs, package versions, or docs URLs. If you need a version, use the latest stable you know and pin it.",
    "- NEVER include secrets, tokens, or private keys in any file. Use environment variables with an .env.example template.",
    "- Keep the project LEAN: only files the app needs (aim for the smallest complete file set, not a maximal one).",
    "",
    // --- أوامر الإعداد: تُعرض للمستخدم وتُنفّذ لاحقاً، لذا يجب أن تكون آمنة وغير تفاعلية. ---
    "SETUP COMMANDS (setupCommands array):",
    '1. Return the minimal ordered commands to run the app, e.g. "cd <folder> && npm install && npm run dev".',
    "2. Each command must be non-interactive and valid on the target platform.",
    "3. Never include destructive commands. Never include commands that publish, deploy, or delete data.",
    "4. Your final response MUST be a JSON object that includes the `folderName`, `description`, `files`, and `setupCommands`.",
  ].join("\n");
}

