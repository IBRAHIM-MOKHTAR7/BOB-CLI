/**
 * تخطيط مجموعة مسارات المصادقة (Auth Route Group).
 *
 * المجلد (auth) لا يضيف جزءاً إلى عنوان URL؛ وظيفته تجميع صفحات الدخول
 * (مثل sign-in) تحت تخطيط واحد بسيط: توسيط المحتوى في منتصف الشاشة وبعرض
 * كامل. فصل هذا التخطيط عن التخطيط الجذري يمنع تكرار أنماط التوسيط في كل
 * صفحة مصادقة، ويسمح بإضافة صفحات أخرى (تسجيل، استعادة كلمة مرور) لاحقاً
 * بالوراثة نفسها.
 */

// React مطلوب لاستخدام النوع React.ReactNode في تعريف الخصائص
import React from 'react'

// المكوّن يستقبل محتوى الصفحة الابنة ويعرضه في حاوية مرنة تُوسّطه أفقياً ورأسياً
const AuthLayout = ({ children }: { children: React.ReactNode }) => {
    return (
        // min-h-screen يضمن أن التوسيط يبدو صحيحاً حتى لو كان المحتوى قصيراً
        <div className='flex flex-col items-center justify-center min-h-screen w-full'>{children}</div>
    )
}

export default AuthLayout