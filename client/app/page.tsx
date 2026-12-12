import { SiteHeader } from "@/components/site-header"

import { HeroSection } from "@/components/landing/hero-section"
import { ModesSection } from "@/components/landing/modes-section"
import { FeaturesSection } from "@/components/landing/features-section"
import { ProvidersSection } from "@/components/landing/providers-section"
import { SecuritySection } from "@/components/landing/security-section"
import { InstallSection } from "@/components/landing/install-section"
import { CommandsSection } from "@/components/landing/commands-section"
import { CtaSection, LandingFooter } from "@/components/landing/cta-section"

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
