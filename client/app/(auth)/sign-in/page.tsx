"use client"
/**
 * صفحة تسجيل الدخول.
 *
 * تعرض نموذج الدخول (LoginForm) فقط للزائر غير المسجّل. أما المستخدم الذي
 * يملك جلسة صالحة فيُعاد توجيهه إلى الصفحة الرئيسية، حتى لا يرى نموذجاً
 * لا معنى له. أثناء التحقق من الجلسة نعرض Spinner بدل وميض النموذج ثم
 * اختفائه، وهو ما يمنع "قفزة" مرئية مزعجة عند التحميل.
 */
// نموذج الدخول الفعلي (أزرار OAuth/البريد) المعزول في مكوّن مستقل
import { LoginForm } from '@/components/login-form'
// مؤشر التحميل المستخدم أثناء انتظار نتيجة فحص الجلسة
import { Spinner } from '@/components/ui/spinner';
// عميل المصادقة: يوفّر hook useSession للوصول إلى حالة الجلسة الحالية
import { authClient } from '@/lib/auth-client';
// useRouter لإجراء إعادة توجيه برمجية دون رابط مرئي
import { useRouter } from 'next/navigation';
// useEffect لتشغيل إعادة التوجيه كأثر جانبي بعد تغيّر حالة الجلسة
import { useEffect } from 'react';
// استيراد React (غير مستخدم مباشرة هنا، لكنه جزء من نمط الملف الحالي)
import React from 'react'

// مكوّن الصفحة: يقرأ الجلسة، يوجّه المسجّلين بعيداً، ويعرض النموذج للبقية
const Page = () => {
    // data تحمل الجلسة والمستخدم، وisPending تعني أن الفحص لم ينتهِ بعد
    const { data, isPending, } = authClient.useSession();
    const router = useRouter();

    // ننتظر انتهاء الفحص قبل الحكم على حالة المستخدم؛ replace بدل push
    // كي لا يبقى زر الرجوع عالقاً على صفحة الدخول بعد تسجيل الدخول
    useEffect(() => {
        if (!isPending && data?.session && data?.user) {
            router.replace("/")
        }
    }, [isPending, data, router])

    // حالة التحميل: الفحص جارٍ، فلا نعرف بعد أي واجهة نعرض
    if (isPending) {
        return (
            <div className="flex flex-col items-center justify-center h-screen">
                <Spinner />
            </div>
        )
    }

    // المستخدم مسجّل: نعيد null لأن إعادة التوجيه في الأثر أعلاه ستتولى الأمر،
    // وعرض النموذج ولو للحظة سيكون مربكاً
    if (data?.session && data?.user) {
        return null
    }
    // الزائر غير مسجّل: هذا هو المسار الطبيعي لعرض نموذج الدخول
    return (

        <LoginForm />

    )
}

export default Page