/**
 * وحدة المصادقة في BOB CLI: تسجيل الدخول عبر OAuth Device Flow، وتخزين
 * التوكن مشفّراً، وإدارته لبقية الأوامر.
 *
 * أهمية الملف: كل أوامر الدردشة تعتمد على `getStoredToken` و`isTokenExpired`
 * من هنا، فأي خلل في التخزين أو التشفير يمنع المستخدم من استخدام التطبيق
 * بالكامل. كما أن Device Flow هو ما يجعل تسجيل الدخول ممكناً على جهاز بلا
 * متصفح أو خادم محلي، لذلك تُعرض تعليمات المتصفح والرمز بوضوح.
 */

// مكوّنات clack لواجهة الطرفية التفاعلية
import { cancel, confirm, intro, isCancel, outro  } from "@clack/prompts";
// logger من better-auth لتسجيل أخطاء المصادقة بصيغة موحّدة
import { logger } from "better-auth";
// عميل better-auth + إضافة Device Authorization لتنفيذ تدفق OAuth
import { createAuthClient } from "better-auth/client";
import { deviceAuthorizationClient } from "better-auth/client/plugins";
import chalk from "chalk";
// crypto لتوليد مفتاح الجهاز وتشفير AES-256-GCM
import crypto from "crypto";
import { Command } from "commander";
// fs/promises للتعامل غير المتزامن مع ملفات الإعداد والتوكن
import fs from "fs/promises";
// open لفتح صفحة التفويض في المتصفح الافتراضي
import open from "open";
// os وpath لبناء مسارات محمولة عبر أنظمة التشغيل
import os from "os";
import path from "path";
import yoctoSpinner from "yocto-spinner";
// zod للتحقق من خيارات سطر الأوامر قبل استخدامها
import { z } from "zod";
// fileURLToPath لتحويل import.meta.url إلى مسار ملف حقيقي
import { fileURLToPath } from "url";
import dotenv from "dotenv";

// نحسب مسار الملف الحالي كي نجد .env الخاص بالمشروع بغض النظر عن مجلد التشغيل
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// نحمّل .env الافتراضي (مجلد التشغيل) ثم .env الجذري للمشروع؛ الثاني يغطي
// حالة تشغيل CLI من داخل مجلد فرعي مثل server/.
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

// استيراد الإعدادات يأتي بعد dotenv كي يقرأ resolveServerUrl متغيرات البيئة المحمّلة
import { resolveServerUrl } from "../../lib/user-config.js";

// عنوان خادم المصادقة الافتراضي؛ BETTER_AUTH_URL يسمح بتجاوزه في التطوير
const DEMO_URL = process.env.BETTER_AUTH_URL || "http://localhost:3005";
// معرّف عميل OAuth المسجّل في GitHub؛ وجوده شرط لبدء Device Flow
const CLIENT_ID = process.env.GITHUB_CLIENT_ID;
// مجلد إعداد المستخدم المشترك مع بقية أوامر CLI
export const CONFIG_DIR = path.join(os.homedir(), ".better-auth");
// ملف التوكن المشفّر — تصديره يسمح للأوامر الأخرى بعرض مساره للمستخدم
export const TOKEN_FILE = path.join(CONFIG_DIR, "token.json");
// مفتاح التشفير الخاص بهذا الجهاز؛ منفصل عن التوكن كي لا يكفي نسخ ملف واحد
const KEY_FILE = path.join(CONFIG_DIR, ".machine-key");

// ============================================
// تشفير التوكن (AES-256-GCM بمفتاح خاص بكل جهاز)
// يحمي التوكن من القراءة العابرة للملفات ومن مزامنة النسخ الاحتياطية.
// ============================================

/**
 * إرجاع مفتاح تشفير الجهاز، وتوليده عند أول تشغيل.
 *
 * السبب: المفتاح يُخزَّن محلياً بجوار التوكن؛ هذا لا يحمي من خصم يملك
 * الجهاز، لكنه يمنع قراءة التوكن من نسخة احتياطية منقولة أو من ملف
 * مُشارك بالخطأ، وهو تهديد واقعي أكثر بكثير.
 */
async function getMachineKey() {
  try {
    return await fs.readFile(KEY_FILE);
  } catch {
    // أول تشغيل — نولّد مفتاحاً فريداً لهذا الجهاز (32 بايت = AES-256)
    await fs.mkdir(CONFIG_DIR, { recursive: true });
    const key = crypto.randomBytes(32);
    await fs.writeFile(KEY_FILE, key);
    return key;
  }
}

/**
 * تشفير نص بـ AES-256-GCM وإرجاعه base64.
 *
 * نستخدم GCM لأنه يوفر سرية + سلامة (auth tag) في آنٍ واحد: أي تعديل
 * على الملف يُكتشف عند فك التشفير بدل إنتاج بيانات صامتة خاطئة.
 * التنسيق الناتج: [12 بايت IV][16 بايت tag][النص المشفّر] ثم base64.
 */
function encrypt(plain: string, key: Buffer) {
  // IV عشوائي لكل عملية تشفير؛ إعادة استخدامه مع GCM تكسر الأمان
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  // auth tag يثبت أن البيانات لم تُعدّل
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

/**
 * فك تشفير الحمولة المنتَجة من `encrypt` بنفس المفتاح.
 * نقرأ الأجزاء بالترتيب المعروف (IV ثم tag ثم البيانات)؛ أي تغيير في
 * الطول أو الترتيب يجعل `final()` يرمي استثناءً، وهو ما نريد اكتشافه.
 */
function decrypt(payload: string, key: Buffer) {
  const buf = Buffer.from(payload, "base64");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

// ============================================
// إدارة التوكن (مصدَّرة لتستخدمها بقية الأوامر)
// ============================================

/** شكل التوكن المخزَّن؛ الحقول اختيارية لأن الخادم قد لا يعيدها كلها. */
export interface StoredToken {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  scope?: string;
  expires_at?: string | null;
  created_at?: string;
}

/**
 * قراءة التوكن المخزَّن وفك تشفيره.
 *
 * نتعامل أيضاً مع الصيغة القديمة (JSON نصي غير مشفّر) ونرقّيها تلقائياً
 * عند أول قراءة، حتى لا يُجبر المستخدم على تسجيل الدخول من جديد بعد تحديث
 * CLI. أي فشل آخر (مفتاح مختلف، ملف تالف) يُعاد كـ null مع رسالة واضحة،
 * لأن الاستمرار بتوكن غير موثوق أسوأ من مطالبة المستخدم بالدخول مجدداً.
 */
export async function getStoredToken(): Promise<StoredToken | null> {
  try {
    const data = await fs.readFile(TOKEN_FILE, "utf-8");

    let json: any;
    if (data.trimStart().startsWith("{")) {
      // توكن قديم بصيغة نصية — نحلله ثم نرقّيه إلى النسخة المشفّرة
      json = JSON.parse(data);
      try {
        await storeToken(json);
      } catch {
        // محاولة أفضل-جهد — الملف القديم يبقى صالحاً في كل الأحوال
      }
      return json;
    }

    // الصيغة الحالية: base64 مشفّر، ويحتاج مفتاح هذا الجهاز لفكّه
    const key = await getMachineKey();
    json = JSON.parse(decrypt(data.trim(), key));
    return json;
  } catch (error: any) {
    // ملف مفقود، بيانات تالفة، أو مفتاح غير قابل للقراءة
    if (error?.code !== "ENOENT") {
      // لا نزعج المستخدم برسالة عند أول تشغيل (ENOENT) لأنه ليس خطأً
      console.error(
        chalk.yellow(
          "⚠️  Stored session is unreadable (possibly from another machine). Run 'BOB login' again."
        )
      );
    }
    return null;
  }
}

/**
 * تشفير التوكن وحفظه مع بيانات وصفية.
 *
 * نحتفظ بـ expires_at محسوباً مسبقاً كي لا تحتاج كل قراءة إلى إعادة حساب
 * الوقت، ونحفظ created_at لأغراض التشخيص. نعيد boolean بدل رمي استثناء
 * لأن فشل الحفظ لا يجب أن يُسقط عملية الدخول كلها (التوكن صالح لهذه الجلسة).
 */
export async function storeToken(token: any): Promise<boolean> {
  try {
    // التأكد من وجود مجلد الإعداد قبل الكتابة
    await fs.mkdir(CONFIG_DIR, { recursive: true });

    // تخزين التوكن مع البيانات الوصفية
    const tokenData = {
      access_token: token.access_token,
      refresh_token: token.refresh_token, // يُحفظ إن وُجد
      token_type: token.token_type || "Bearer",
      scope: token.scope,
      // الخادم يعيد expires_in بالثواني؛ نحوّله إلى تاريخ مطلق ليبقى صالحاً
      // بعد إعادة تشغيل CLI. إن لم يوجد نستخدم expires_at الجاهز أو null.
      expires_at: token.expires_in
        ? new Date(Date.now() + token.expires_in * 1000).toISOString()
        : token.expires_at || null,
      created_at: new Date().toISOString(),
    };

    const key = await getMachineKey();
    // التشفير يشمل كل الحقول، فلا يبقى أي جزء من التوكن مقروءاً على القرص
    await fs.writeFile(TOKEN_FILE, encrypt(JSON.stringify(tokenData, null, 2), key), "utf-8");
    return true;
  } catch (error: any) {
    console.error(chalk.red("Failed to store token:"), error.message);
    return false;
  }
}

/**
 * حذف ملف التوكن (تسجيل الخروج).
 * نعيد false بدل رمي استثناء إذا كان الملف غير موجود أصلاً، لأن النتيجة
 * العملية واحدة: لا يوجد توكن مخزَّن بعد الآن.
 */
export async function clearStoredToken(): Promise<boolean> {
  try {
    await fs.unlink(TOKEN_FILE);
    return true;
  } catch (error) {
    // الملف غير موجود أو لا يمكن حذفه
    return false;
  }
}

/**
 * true إذا انتهت صلاحية التوكن (أو تنتهي خلال 5 دقائق).
 * تقبل توكنًا جاهزًا اختياريًا، وإلا تقرأ المخزَّن بنفسها.
 *
 * هامش الخمس دقائق مقصود: يمنع أن يبدأ طلب طويل بتوكن صالح ثم ينتهي
 * في منتصفه، ويترك وقتاً كافياً لإعادة تسجيل الدخول بهدوء.
 */
export async function isTokenExpired(token: StoredToken | null = null): Promise<boolean> {
  const t = token || (await getStoredToken());
  if (!t || !t.expires_at) {
    // لا توكن أو لا تاريخ انتهاء معروف → نعتبره منتهياً احتياطاً
    return true;
  }

  const expiresAt = new Date(t.expires_at);
  const now = new Date();

  // يُعتبر منتهياً إذا بقي أقل من 5 دقائق
  return expiresAt.getTime() - now.getTime() < 5 * 60 * 1000;
}

/**
 * إلزام وجود جلسة صالحة، وإلا إنهاء العملية برسالة إرشادية.
 *
 * تُستخدم في أوامر غير تفاعلية تحتاج توكنًا مؤكدًا؛ الإنهاء بـ exit(1)
 * مقصود كي تفشل السكربتات المستدعية بدل المتابعة بلا مصادقة.
 */
export async function requireAuth(): Promise<StoredToken> {
  const token = await getStoredToken();

  if (!token) {
    console.log(
      chalk.red("❌ Not authenticated. Please run 'BOB login' first.")
    );
    process.exit(1);
  }

  if (await isTokenExpired(token)) {
    console.log(
      chalk.yellow("⚠️  Your session has expired. Please login again.")
    );
    console.log(chalk.gray("   Run: BOB login\n"));
    process.exit(1);
  }

  return token;
}

// ============================================
// أمر تسجيل الدخول
// ============================================

/**
 * تدفق Device Flow الكامل:
 * 1) نطلب من الخادم device_code + user_code.
 * 2) نعرض على المستخدم رابط التفويض والرمز ونفتح المتصفح اختيارياً.
 * 3) نستمر في الاستقصاء (polling) حتى يوافق المستخدم أو تنتهي المهلة.
 * 4) نحفظ التوكن مشفّراً بعد النجاح.
 *
 * السبب في هذا التدفق: CLI لا يملك صفحة إعادة توجيه، وDevice Flow مصمم
 * تحديداً للأجهزة التي لا تستطيع استقبال redirect، فلا نضطر لطلب كلمة مرور
 * داخل الطرفية ولا لتشغيل خادم محلي.
 */
export async function loginAction(opts: any) {
  // نتحقق من شكل الخيارات بدل الوثوق بـ any القادم من commander
  const options = z
    .object({
      serverUrl: z.string().optional(),
      clientId: z.string().optional(),
    })
    .parse(opts);

  // الأولوية: خيار سطر الأوامر > إعداد المستخدم > الافتراضي
  const serverUrl = options.serverUrl || (await resolveServerUrl()) || DEMO_URL;
  const clientId = options.clientId || CLIENT_ID;

  intro(chalk.bold("🔐 Better Auth CLI Login"));

  if (!clientId) {
    // بلا client_id لا يمكن بدء التدفق أصلاً؛ نوقف هنا برسالة قابلة للتنفيذ
    logger.error("CLIENT_ID is not set in .env file");
    console.log(
      chalk.red("\n❌ Please set GITHUB_CLIENT_ID in your .env file")
    );
    process.exit(1);
  }

  // التحقق من وجود جلسة سابقة: إعادة الدخول قرار المستخدم لا نفعلها تلقائياً
  const existingToken = await getStoredToken();
  const expired = await isTokenExpired();

  if (existingToken && !expired) {
    const shouldReauth = await confirm({
      message: "You're already logged in. Do you want to log in again?",
      initialValue: false,
    });

    if (isCancel(shouldReauth) || !shouldReauth) {
      cancel("Login cancelled");
      process.exit(0);
    }
  }

  // إنشاء عميل المصادقة مع إضافة Device Authorization.
  // baseURL هو نفسه الخادم الذي ستستخدمه بقية الأوامر، كي لا يُحفظ توكن
  // صادر من خادم ويُستخدم ضد خادم آخر.
  const authClient = createAuthClient({
    baseURL: serverUrl,
    plugins: [deviceAuthorizationClient()],
  });

  const spinner = yoctoSpinner({ text: "Requesting device authorization..." });
  spinner.start();

  try {
    // طلب device code من الخادم؛ النطاقات تطلب الهوية والبريد لعرض whoami
    const { data, error } = await authClient.device.code({
      client_id: clientId,
      scope: "openid profile email",
    });

    spinner.stop();

    if (error || !data) {
      logger.error(
        `Failed to request device authorization: ${
          (error as any)?.error_description || (error as any)?.message || "Unknown error"
        }`
      );

      // نترجم أشهر حالتي فشل إلى إرشاد عملي بدل رمز HTTP مجرد:
      // 404 يعني عادة خادم مصادقة غير مشغّل، و400 يعني client_id خاطئاً.
      if (error?.status === 404) {
        console.log(chalk.red("\n❌ Device authorization endpoint not found."));
        console.log(chalk.yellow("   Make sure your auth server is running."));
      } else if (error?.status === 400) {
        console.log(
          chalk.red("\n❌ Bad request - check your CLIENT_ID configuration.")
        );
      }

      process.exit(1);
    }

    // بيانات التدفق: device_code سري للاستقصاء، user_code يُعرض للمستخدم،
    // وinterval هو الحد الأدنى بين المحاولات الذي يفرضه الخادم.
    const {
      device_code,
      user_code,
      verification_uri,
      verification_uri_complete,
      interval = 5,
      expires_in,
    } = data;

    // عرض تعليمات التفويض — الرمز يجب أن يبقى ظاهراً حتى ينسخه المستخدم
    console.log("");
    console.log(chalk.cyan("📱 Device Authorization Required"));
    console.log("");
    // النسخة الكاملة تتضمن الرمز مسبقاً، وهي أسرع للمستخدم إن توفرت
    console.log(
      `Please visit: ${chalk.underline.blue(
        verification_uri_complete || verification_uri
      )}`
    );
    console.log(`Enter code: ${chalk.bold.green(user_code)}`);
    console.log("");

    // فتح المتصفح اختيارياً: بعض البيئات (SSH/خادم) بلا متصفح،
    // وبعض المستخدمين يفضلون فتح الرابط يدوياً على جهاز آخر.
    const shouldOpen = await confirm({
      message: "Open browser automatically?",
      initialValue: true,
    });

    if (!isCancel(shouldOpen) && shouldOpen) {
      const urlToOpen = verification_uri_complete || verification_uri;
      await open(urlToOpen);
    }

    // بدء الاستقصاء — نطبع المهلة بالدقائق كي يعرف المستخدم كم بقي
    console.log(
      chalk.gray(
        `Waiting for authorization (expires in ${Math.floor(
          expires_in / 60
        )} minutes)...`
      )
    );

    // الاستقصاء لا يعود إلا بتوكن صالح أو بإنهاء العملية برسالة خطأ
    const token = await pollForToken(
      authClient,
      device_code,
      clientId,
      interval
    );

    if (token) {
      // حفظ التوكن مشفّراً. الفشل هنا لا يلغي نجاح الدخول، لكنه يعني أن
      // الجلسة الحالية فقط هي الصالحة، لذا ننبّه بدل التظاهر بالنجاح الكامل.
      const saved = await storeToken(token);

      if (!saved) {
        console.log(
          chalk.yellow("\n⚠️  Warning: Could not save authentication token.")
        );
        console.log(
          chalk.yellow("   You may need to login again on next use.")
        );
      }

      // جلب بيانات المستخدم لعرض ترحيب شخصي؛ نمرر التوكن الجديد صراحةً
      // لأن الجلسة قد لا تكون مثبتة بعد في عميل المصادقة.
      const { data: session } = await authClient.getSession({
        fetchOptions: {
          headers: {
            Authorization: `Bearer ${(token as any).access_token}`,
          },
        },
      });

      // الاسم أولاً، ثم البريد، ثم بديل محايد إن لم يتوفر أي منهما
      outro(
        chalk.green(
          `✅ Login successful! Welcome ${
            session?.user?.name || session?.user?.email || "User"
          }`
        )
      );

      console.log(chalk.gray(`\n📁 Token saved to: ${TOKEN_FILE}`));
      console.log(
        chalk.gray("   You can now use AI commands without logging in again.\n")
      );
    }
  } catch (err: any) {
    // أي خطأ غير متوقع في التدفق (شبكة/استجابة غير متوقعة) — نوقف المؤشر
    // ونطبع سبباً واحداً واضحاً بدل ترك الواجهة معلقة.
    spinner.stop();
    console.error(chalk.red("\nLogin failed:"), err.message);
    process.exit(1);
  }
}

/**
 * استقصاء نقطة token حتى يوافق المستخدم على التفويض.
 *
 * بروتوكول Device Flow لا يسمح بمعرفة الموافقة فوراً؛ الخادم يعيد
 * `authorization_pending` ما دام المستخدم لم يقرر. نكرر المحاولة كل
 * interval، ونحترم `slow_down` بزيادة الفاصل، لأن تجاهله قد يؤدي إلى
 * حجب العميل من الخادم.
 */
async function pollForToken(authClient: any, deviceCode: string, clientId: string, initialInterval: number) {
  let pollingInterval = initialInterval;
  const spinner = yoctoSpinner({ text: "", color: "cyan" });
  let dots = 0;

  return new Promise((resolve, reject) => {
    const poll = async () => {
      // حركة نقاط بسيطة (0..3) تُظهر أن العملية ما زالت حيّة بصرياً
      dots = (dots + 1) % 4;
      spinner.text = chalk.gray(
        `Polling for authorization${".".repeat(dots)}${" ".repeat(3 - dots)}`
      );
      if (!spinner.isSpinning) spinner.start();

      try {
        const { data, error } = await authClient.device.token({
          // نوع المنحة القياسي في RFC 8628 لـ Device Flow
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          device_code: deviceCode,
          client_id: clientId,
          fetchOptions: {
            headers: {
              // تعريف بسيط للعميل في سجلات الخادم
              "user-agent": `Better Auth CLI`,
            },
          },
        });

        if (data?.access_token) {
          spinner.stop();
          console.log(chalk.green("✅ Authenticated successfully!"));
          console.log(chalk.gray("   Token stored securely in ~/.better-auth/token.json"));
          resolve(data);
          return;
        } else if (error) {
          switch ((error as any).error) {
            case "authorization_pending":
              // المستخدم لم يوافق بعد — نستمر في الاستقصاء بهدوء
              break;
            case "slow_down":
              // الخادم يطلب التباطؤ؛ نزيد 5 ثوانٍ كما يوصي البروتوكول
              pollingInterval += 5;
              break;
            case "access_denied":
              // رفض صريح من المستخدم — لا فائدة من الاستمرار
              spinner.stop();
              logger.error("Access was denied by the user");
              process.exit(1);
              break;
            case "expired_token":
              // انتهت صلاحية device_code قبل الموافقة؛ يلزم بدء تدفق جديد
              spinner.stop();
              logger.error("The device code has expired. Please try again.");
              process.exit(1);
              break;
            default:
              // أي رمز خطأ آخر غير معروف — نفشل برسالة الخادم نفسها
              spinner.stop();
              logger.error(`Error: ${(error as any).error_description}`);
              process.exit(1);
          }
        }
      } catch (err: any) {
        // فشل شبكة أثناء الاستقصاء: لا معنى لإعادة المحاولة بلا نهاية
        spinner.stop();
        logger.error(`Network error: ${err.message}`);
        process.exit(1);
      }

      // جدولة المحاولة التالية بالفاصل الحالي (قد يكون زاد بعد slow_down)
      setTimeout(poll, pollingInterval * 1000);
    };

    // أول محاولة تبدأ بعد interval كي نمنح المستخدم وقتاً لفتح الرابط
    setTimeout(poll, pollingInterval * 1000);
  });
}

// ============================================
// أمر تسجيل الخروج
// ============================================

/**
 * حذف التوكن المحلي بعد تأكيد صريح.
 * لا نستدعي الخادم لإبطال التوكن (لا توجد نقطة revoke في هذا التدفق)؛
 * الحذف المحلي يمنع CLI من استخدامه، وهو ما يطلبه المستخدم عادةً.
 */
export async function logoutAction() {
  intro(chalk.bold("👋 Logout"));

  const token = await getStoredToken();

  if (!token) {
    // الخروج بلا جلسة ليس خطأً — ننهي بنجاح ورسالة ودّية
    console.log(chalk.yellow("You're not logged in."));
    process.exit(0);
  }

  const shouldLogout = await confirm({
    message: "Are you sure you want to logout?",
    initialValue: false,
  });

  if (isCancel(shouldLogout) || !shouldLogout) {
    cancel("Logout cancelled");
    process.exit(0);
  }

  const cleared = await clearStoredToken();

  if (cleared) {
    outro(chalk.green("✅ Successfully logged out!"));
  } else {
    // فشل الحذف يعني بقاء التوكن صالحاً — نصرّح بذلك بدل الادعاء بالنجاح
    console.log(chalk.yellow("⚠️  Could not clear token file."));
  }
}

// ============================================
// أمر whoami
// ============================================

/**
 * عرض هوية المستخدم المسجّل عبر /api/me.
 * نستخدم fetch مباشرةً هنا (لا apiRequest) لأن هذا الأمر يعمل قبل أن
 * تكتمل طبقة العميل الموحّد، ولأنه يريد التعامل مع استجابة غير OK كرسالة
 * ودّية بدل رمي ApiRequestError.
 */
export async function whoamiAction(opts: any) {
  // requireAuth يضمن وجود توكن غير منتهٍ أو ينهي العملية برسالة واضحة
  const token = await requireAuth();
  if (!token?.access_token) {
    console.log("No access token found. Please login.");
    process.exit(1);
  }

  const serverUrl = (await resolveServerUrl()) || DEMO_URL;

  try {
    const res = await fetch(`${serverUrl.replace(/\/+$/, "")}/api/me`, {
      headers: {
        Authorization: `Bearer ${token.access_token}`,
      },
    });

    if (!res.ok) {
      // غالباً 401: التوكن صالح شكلياً لكن الخادم لا يعرف الجلسة
      console.log(chalk.yellow("\nUser session not found or expired. Please run 'BOB login' again."));
      return;
    }

    const data: any = await res.json();
    const user = data?.user;

    if (user) {
      console.log(
        chalk.bold.greenBright(`\n👤 User: ${user.name || "Developer"}
📧 Email: ${user.email}
👤 ID: ${user.id}`)
      );
    } else {
      // استجابة ناجحة لكن بلا كائن user — عقد API غير متوقع
      console.log(chalk.yellow("\nUser not found for this session token."));
    }
  } catch (err: any) {
    // فشل شبكة/JSON — نطبع السبب ونعيد التحكم للمستخدم
    console.error(chalk.red("Failed to fetch user details:"), err.message);
  }
}

// ============================================
// تسجيل أوامر commander
// ============================================

// الوصف والخيارات نصوص واجهة تظهر في --help، لذا تبقى بالإنجليزية
export const login = new Command("login")
  .description("Login to Better Auth")
  .option("--server-url <url>", "The Better Auth server URL (defaults to BOB setup config)")
  .option("--client-id <id>", "The OAuth client ID", CLIENT_ID)
  .action(loginAction);

export const logout = new Command("logout")
  .description("Logout and clear stored credentials")
  .action(logoutAction);

export const whoami = new Command("whoami")
  .description("Show current authenticated user")
  .option("--server-url <url>", "The Better Auth server URL (defaults to BOB setup config)")
  .action(whoamiAction);