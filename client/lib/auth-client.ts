/**
 * عميل المصادقة (Auth Client) للتطبيق في المتصفح.
 *
 * ينشئ نسخة better-auth موجّهة إلى خادم الـ API، ويضيف إضافة تفويض الأجهزة
 * (Device Authorization) التي تتيح لصفحة /device الموافقة على أجهزة CLI أو
 * رفضها. هذا الملف هو المصدر الوحيد لعميل المصادقة، ما يضمن استخدام نفس
 * الإعدادات (baseURL والإضافات) في كل مكوّنات الواجهة.
 */

// دالة قراءة متغيرات البيئة المتحقق منها (تعطي عنوان الـ API).
import { clientEnv } from "@/lib/env"

// منشئ عميل المصادقة الخاص بـ React من better-auth.
import { createAuthClient } from "better-auth/react"

// إضافة تفويض الأجهزة اللازمة لتدفّق تسجيل دخول CLI.
import { deviceAuthorizationClient } from "better-auth/client/plugins"

// العميل المشترك: يوجّه الطلبات إلى خادم الـ API ويسجّل إضافة تفويض الأجهزة.
export const authClient = createAuthClient({
    baseURL: clientEnv().apiUrl,

    plugins: [
        deviceAuthorizationClient(),
    ],
})