/**
 * صفحة تأكيد تفويض الجهاز (Device Approval).
 *
 * هذه صفحة غلاف رقيقة حول مكوّن DeviceApprovalContent. سبب وجودها أن
 * المكوّن الداخلي يستخدم useSearchParams لقراءة user_code من الرابط، وهذا
 * يتطلّب حدود Suspense في Next.js وإلا فشل البناء/الترطيب. الصفحة نفسها
 * لا تحمل منطقاً كي يبقى الفصل واضحاً: هنا التغليف، وهناك التفاعل.
 */

// Suspense من React لعرض بديل أثناء تحميل المكوّن الذي يقرأ معاملات الرابط
import { Suspense } from "react";
// مؤشر تحميل بسيط يظهر كبديل مؤقت لحين جهوزية المحتوى
import { Spinner } from "@/components/ui/spinner";
// المكوّن الفعلي الذي يتحقق من الكود ويعرض واجهة الموافقة/الرفض
import DeviceApprovalContent from "@/components/approve-content";

// مكوّن الصفحة: يغلّف المحتوى بـ Suspense لأن قراءة query string
// تتطلّب ذلك في App Router، ويمنح المستخدم مؤشر انتظار بدل شاشة فارغة
export default function DeviceApprovalPage() {
    return (
        <Suspense fallback={<Spinner />}>
            <DeviceApprovalContent />
        </Suspense>
    );
}