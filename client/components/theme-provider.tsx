"use client"

/**
 * مزوّد السمة (Theme Provider) للتطبيق.
 *
 * يغلّف التطبيق بمزوّد next-themes لتفعيل التبديل بين السمة الفاتحة والداكنة
 * وحفظ اختيار المستخدم. وجوده في أعلى شجرة المكوّنات ضروري كي تستطيع كل
 * المكوّنات (مثل ThemeToggle) قراءة السمة الحالية وتغييرها.
 */

// استيراد React كاملاً لاستخدام نوع ComponentProps.
import * as React from "react"

// مزوّد السمة الأصلي من next-themes، نعيد تصديره باسم محلي.
import { ThemeProvider as NextThemesProvider } from "next-themes"

/**
 * غلاف حول NextThemesProvider يمرّر كل الخصائص (props) كما هي.
 * scriptProps={{ async: true }} يجعل سكربت التهيئة يُحمَّل بشكل غير متزامن
 * كي لا يعيق عرض الصفحة.
 */
export function ThemeProvider({
    children,
    ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
    return (
        <NextThemesProvider scriptProps={{ async: true }} {...props}>
            {/* شجرة التطبيق التي تحتاج الوصول إلى سياق السمة */}
            {children}
        </NextThemesProvider>
    )
}