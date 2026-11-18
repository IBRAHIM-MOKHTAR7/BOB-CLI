"use client"

/**
 * مكوّن أمر التثبيت القابل للنسخ في صفحة الهبوط.
 *
 * يعرض أمر تثبيت BOB CLI داخل صندوق شبيه بالطرفية، ويتيح للمستخدم نسخه
 * بنقرة واحدة مع تأكيد بصري (تغيّر الأيقونة إلى علامة صح). هذا المكوّن هو
 * نقطة البداية العملية للمستخدم الجديد: من دونه سيكون عليه كتابة الأمر يدوياً.
 */

// hook الحالة المحلية لتتبّع نجاح النسخ مؤقتاً.
import { useState } from "react"

// أيقونات النسخ وعلامة النجاح.
import { Check, Copy } from "lucide-react"

/**
 * أمر التثبيت القابل للنسخ في صفحة الهبوط.
 * يمكن للمكوّنات الخادمية عرضه؛ الجزء الذي يحتاج المتصفح هو معالج النقر فقط.
 */
export function InstallCommand({ command = "npm install -g bob-ai-cli" }: { command?: string }) {
  // هل نُسخ الأمر للتو؟ يُستخدم لتبديل الأيقونة والنص التعريفي مؤقتاً.
  const [copied, setCopied] = useState(false)

  /**
   * نسخ أمر التثبيت إلى حافظة المتصفح.
   * بعد النجاح نُظهر علامة صح لمدة ثانيتين ثم نعيد الحالة الأصلية.
   */
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(command)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // قد يُرفض الوصول إلى الحافظة (مثل السياق غير الآمن) — نُبقي الأمر
      // قابلاً للتحديد كي يستطيع المستخدم نسخه يدوياً.
    }
  }

  return (
    // الزر بالكامل قابل للنقر، ويحمل نصاً بديلاً لقارئات الشاشة يتغيّر حسب الحالة.
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? "Copied to clipboard" : "Copy install command"}
      className="group flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-zinc-900/70 px-5 py-4 text-left shadow-sm backdrop-blur transition-colors hover:border-primary/40"
    >
      {/* الأمر نفسه بخط أحادي المسافة مع رمز "$" غير قابل للتحديد لمحاكاة الطرفية */}
      <code className="overflow-x-auto font-mono text-sm text-zinc-100 sm:text-base">
        <span className="mr-2 select-none text-primary">$</span>
        {command}
      </code>
      {/* أيقونة النسخ/النجاح تتغيّر لونها عند مرور المؤشر بفضل مجموعة group */}
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 text-zinc-400 transition-colors group-hover:border-primary/40 group-hover:text-primary">
        {copied ? <Check className="size-4 text-green-400" /> : <Copy className="size-4" />}
      </span>
    </button>
  )
}
