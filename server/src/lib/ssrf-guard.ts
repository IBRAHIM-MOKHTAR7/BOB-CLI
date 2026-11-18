/**
 * حماية SSRF (تزوير الطلبات من جهة الخادم) للأدوات التي تجلب محتوى بعيداً
 * مثل `url_context` و`download_file`.
 *
 * الدور في المشروع: يفحص كل رابط قبل الطلب — البروتوكول، بيانات الاعتماد
 * المضمّنة، اسم المضيف، وعنوان IP بعد حل DNS — ثم يتبع التحويلات (redirects)
 * يدوياً كي يفحص كل قفزة بدلاً من الوثوق بالوجهة النهائية.
 *
 * لماذا هو مهم: بدون هذه الحماية يستطيع النموذج أن يطلب من CLI جلب
 * `http://169.254.169.254/latest/meta-data/iam/...` (بيانات اعتماد سحابية)
 * أو `http://localhost:5432`، ثم قراءة الاستجابة في المحادثة أو الكتابة فوق
 * ملفات المشروع بها. كذلك يمنع إعادة توجيه رابط عام إلى الشبكة الداخلية.
 */

// حل أسماء النطاقات بشكل غير متزامن: نفحص كل العناوين التي يعيدها الاسم.
import { lookup } from "node:dns/promises";
// net.isIP لتمييز العناوين الحرفية (IPv4/IPv6) عن أسماء النطاقات.
import net from "node:net";

/** خطأ رفض أمني لرابط غير مسموح (بروتوكول/مضيف/عنوان داخلي). */
export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    // اسم صريح كي تستطيع الأدوات التمييز بين رفض أمني وفشل شبكة عادي.
    this.name = "UnsafeUrlError";
  }
}

// أسماء مضيفين داخلية معروفة تُرفض حرفياً قبل أي استعلام DNS.
const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "metadata",
  "metadata.google.internal",
  "instance-data",
]);

// لواحق نطاقات محلية/داخلية؛ `.internal` و`.local` شائعة في الشبكات الخاصة،
// و`.home.arpa` مخصصة صراحةً للشبكات المنزلية.
const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];

// البروتوكولات المسموحة افتراضياً؛ file: وgopher: وغيرها وسائل SSRF كلاسيكية.
const DEFAULT_PROTOCOLS = ["http:", "https:"] as const;

/** يفحص عنوان IPv4 مقابل نطاقات loopback والخاصة والتوثيقية المحجوزة. */
function isPrivateIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  // عنوان مشوّه يُعامَل كغير آمن (fail closed) بدل السماح به افتراضياً.
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return true; // مشوّه → يُعامَل كغير آمن
  }
  const [a, b] = parts as [number, number, number, number];

  if (a === 0 || a === 10 || a === 127) return true; // "this network"، خاص، loopback
  if (a === 100 && b >= 64 && b <= 127) return true; // NAT من مستوى المشغّل (carrier-grade NAT)
  if (a === 169 && b === 254) return true; // link-local + بيانات السحابة الوصفية
  if (a === 172 && b >= 16 && b <= 31) return true; // خاص
  if (a === 192 && b === 168) return true; // خاص
  if (a === 192 && b === 0) return true; // 192.0.0/24 + 192.0.2/24 (محجوز/توثيقي)
  if (a === 198 && (b === 18 || b === 19)) return true; // قياس أداء الشبكات
  if (a >= 224) return true; // multicast، محجوز، broadcast
  return false;
}

/** يفحص عنوان IPv6 مقابل loopback وlink-local وunique-local وعناوين IPv4 المُغلَّفة. */
function isPrivateIpv6(address: string): boolean {
  // العناوين IPv4 المُغلَّفة (::ffff:x.x.x.x) تُفحص بقواعد IPv4 نفسها.
  const mapped = address.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return isPrivateIpv4(mapped[1]!);

  if (address === "::" || address === "::1") return true;
  if (address.startsWith("ff")) return true; // بث متعدد (multicast)
  if (address.startsWith("64:ff9b")) return true; // NAT64 (يُترجم إلى IPv4)
  if (address.startsWith("2001:db8")) return true; // نطاق توثيقي
  if (address.startsWith("fe8") || address.startsWith("fe9") ||
      address.startsWith("fea") || address.startsWith("feb")) {
    return true; // fe80::/10 link-local (عنوان محلي للرابط)
  }

  // فحص fc00::/7 (unique-local) عبر أول hextet: القناع 0xfe00 يعطي 0xfc00
  // لكل من fc00:: وfd00::.
  const firstHextet = Number.parseInt(address.split(":")[0] || "0", 16);
  if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local (عنوان محلي فريد)
  return false;
}

/** يعيد true عندما يكون عنوان IP الحرفي loopback/خاصاً/link-local/توثيقياً. */
export function isPrivateAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return isPrivateIpv4(address);
  // IPv6 يُقارن بأحرف صغيرة كي تنجح الفحوص النصية (fe80 مقابل FE80).
  if (family === 6) return isPrivateIpv6(address.toLowerCase());
  // ليس عنوان IP صالحاً: نعيد false هنا لأن هذه الدالة تُستدعى فقط بعد
  // التأكد من أنه IP؛ التحقق من الأسماء يتم في `parseRemoteUrl`.
  return false;
}

/** يزيل الأقواس المربعة التي تحيط بعناوين IPv6 داخل URL. */
function stripBrackets(hostname: string): string {
  // عنوان IPv6 داخل URL يظهر بين قوسين مربعين: [::1]؛ نزيلهما قبل isIP.
  return hostname.replace(/^\[/, "").replace(/\]$/, "");
}

/**
 * يتحقق من رابط بشكل متزامن: قائمة بروتوكولات مسموحة، بلا بيانات اعتماد
 * مضمّنة، بلا اسم مضيف داخلي واضح، وبلا عنوان IP خاص حرفي.
 */
export function parseRemoteUrl(
  rawUrl: string,
  allowedProtocols: readonly string[] = DEFAULT_PROTOCOLS
): URL {
  let url: URL;
  try {
    // `new URL` يتطلب رابطاً مطلقاً؛ الرابط النسبي يرمي استثناءً هنا.
    url = new URL(rawUrl);
  } catch {
    throw new UnsafeUrlError(`Not a valid absolute URL: ${rawUrl}`);
  }

  // `file:` و`ftp:` وغيرها قد تصل إلى موارد محلية أو بروتوكولات غير متوقعة.
  if (!allowedProtocols.includes(url.protocol)) {
    throw new UnsafeUrlError(
      `Only ${allowedProtocols.join(", ")} URLs are allowed (got "${url.protocol}")`
    );
  }

  // `http://user:pass@host` قد تُستخدم لتهريب مضيف آخر أو تسريب أسرار في السجلات.
  if (url.username || url.password) {
    throw new UnsafeUrlError("URLs with embedded credentials are not allowed");
  }

  // التوحيد إلى أحرف صغيرة ضروري لأن DNS غير حساس للحالة، لكن المقارنة النصية
  // مع قائمة الحظر حساسة لها.
  const hostname = stripBrackets(url.hostname).toLowerCase();
  if (!hostname) throw new UnsafeUrlError("URL has no hostname");

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new UnsafeUrlError(`Refusing to fetch internal host "${hostname}"`);
  }

  // عنوان IP حرفي: لا حاجة لـ DNS، لكن يجب فحص النطاق الخاص فوراً.
  if (net.isIP(hostname) && isPrivateAddress(hostname)) {
    throw new UnsafeUrlError(`Refusing to fetch private address "${hostname}"`);
  }

  return url;
}

/**
 * مثل {@link parseRemoteUrl}، لكنه يحل DNS أيضاً ويرفض أسماء المضيفين التي
 * تشير إلى عناوين خاصة (منع إعادة ربط DNS والوصول للشبكة الداخلية).
 */
export async function assertPublicUrl(
  rawUrl: string,
  allowedProtocols: readonly string[] = DEFAULT_PROTOCOLS
): Promise<URL> {
  const url = parseRemoteUrl(rawUrl, allowedProtocols);
  const hostname = stripBrackets(url.hostname);
  // عنوان IP حرفي تم التحقق منه بالفعل في `parseRemoteUrl`؛ لا داعي لاستعلام DNS.
  if (net.isIP(hostname)) return url;

  let addresses: Array<{ address: string }>;
  try {
    // `all: true` ضروري: اسم قد يعيد عدة عناوين، بعضها عام وبعضها داخلي،
    // وفحص الأول فقط يسمح بتجاوز الحماية.
    addresses = await lookup(hostname, { all: true });
  } catch {
    throw new UnsafeUrlError(`Cannot resolve host "${hostname}"`);
  }
  if (addresses.length === 0) {
    throw new UnsafeUrlError(`Cannot resolve host "${hostname}"`);
  }

  for (const { address } of addresses) {
    if (isPrivateAddress(address)) {
      throw new UnsafeUrlError(
        `"${hostname}" resolves to the private address ${address} — refusing to fetch`
      );
    }
  }
  return url;
}

/** خيارات fetch المحمي: كل خيارات RequestInit مع حد للتحويلات. */
export interface GuardedFetchOptions extends RequestInit {
  /** الحد الأقصى لعدد قفزات إعادة التوجيه المتبعة. الافتراضي 5. */
  maxRedirects?: number;
}

/**
 * `fetch` يتحقق من كل قفزة (بما فيها إعادة التوجيه) وفق قواعد SSRF أعلاه.
 * نتبع التحويلات يدوياً عن قصد: `redirect: "follow"` كان سيسمح لرابط عام
 * بأن يعيد توجيه الطلب إلى `127.0.0.1` بعد اجتياز الفحص الأول.
 */
export async function fetchGuardedUrl(
  rawUrl: string,
  options: GuardedFetchOptions = {}
): Promise<Response> {
  const { maxRedirects = 5, ...init } = options;
  let current = rawUrl;

  // الحد `<=` يسمح بالطلب الأصلي زائد maxRedirects قفزة، ثم يفشل بوضوح
  // بدل الدوران في حلقة لا نهائية بين روابط تعيد توجيه بعضها.
  for (let hop = 0; hop <= maxRedirects; hop++) {
    // الفحص في كل تكرار وليس مرة واحدة فقط: هذا هو الفرق الجوهري عن
    // الاعتماد على fetch التلقائي.
    const url = await assertPublicUrl(current);
    const response = await fetch(url, { ...init, redirect: "manual" });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      try {
        // نلغي جسم استجابة التحويل كي لا يبقى المقبس مفتوحاً (تسريب موارد)
        // عند متابعة القفزة التالية.
        await response.body?.cancel();
      } catch {
        // الجسم مستهلك/مغلق بالفعل — لا شيء لتنظيفه.
      }
      if (!location) {
        throw new UnsafeUrlError("Redirect response without a Location header");
      }
      // `new URL(location, url)` يدعم المواقع النسبية في ترويسة Location.
      current = new URL(location, url).toString();
      continue;
    }

    // أي استجابة غير تحويل (2xx/4xx/5xx) تُعاد كما هي؛ فحص المحتوى نفسه
    // مسؤولية الأداة المستدعية.
    return response;
  }

  throw new UnsafeUrlError(`Too many redirects (more than ${maxRedirects})`);
}