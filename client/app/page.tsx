/**
 * الصفحة الرئيسية (Landing Page) لمشروع BOB-CLI.
 *
 * هذه أول صفحة يراها الزائر، ووظيفتها تسويقية بحتة: تعريف سريع بأداة
 * ذكاء اصطناعي تعمل داخل الطرفية (Terminal) بدلاً من المتصفح. تعرض الصفحة
 * الميزات، الأوضاع الثلاثة، مزوّدي النماذج، خطوات التثبيت، وقائمة الأوامر،
 * ثم تدفع الزائر إلى إنشاء حساب عبر GitHub.
 *
 * لماذا صفحة واحدة طويلة؟ لأن كل قسم يجيب عن سؤال محتمل قبل التثبيت
 * (هل توجد مزوّدات مدعومة؟ هل التثبيت معقّد؟ ما الأوامر المتاحة؟)، فيقلّل ذلك
 * الحاجة للتنقل بين صفحات منفصلة أثناء اتخاذ قرار التجربة.
 *
 * البنية: هذا الملف ملف تركيب فقط — كل قسم يعيش في
 * `components/landing/*-section.tsx`، والبيانات الثابتة في
 * `components/landing/landing-data.ts`. الترتيب هنا هو ترتيب إقناع
 * الزائر: الوعد الأساسي (Hero) ثم كيف تعمل (Modes) ثم القدرات (Features)
 * فالمزوّدون والأمان والتثبيت والأوامر، وأخيراً الدعوة للتسجيل (CTA).
 */

// رأس الموقع المشترك أعلى الصفحة.
import { SiteHeader } from "@/components/site-header"
// أقسام الصفحة — كل قسم مكوّن مستقل في مجلد landing.
import { HeroSection } from "@/components/landing/hero-section"
import { ModesSection } from "@/components/landing/modes-section"
import { FeaturesSection } from "@/components/landing/features-section"
import { ProvidersSection } from "@/components/landing/providers-section"
import { SecuritySection } from "@/components/landing/security-section"
import { InstallSection } from "@/components/landing/install-section"
import { CommandsSection } from "@/components/landing/commands-section"
import { CtaSection, LandingFooter } from "@/components/landing/cta-section"

// المكوّن الافتراضي: يجمع الأقسام بالترتيب الذي يبني به الزائر اقتناعه.
export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="font-sans">
        <HeroSection />
        <ModesSection />
        <FeaturesSection />
        <ProvidersSection />
        <SecuritySection />
        <InstallSection />
        <CommandsSection />
        <CtaSection />
        <LandingFooter />
      </main>
    </>
  )
}
