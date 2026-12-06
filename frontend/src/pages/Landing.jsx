import { Navbar, Hero } from "@/components/landing/Hero";
import { About, Features, HowItWorks, MLCapabilities, Benefits } from "@/components/landing/Sections";
import { DashboardPreview, FAQ, Contact, Footer } from "@/components/landing/Extras";

export default function Landing() {
  return (
    <div className="min-h-screen bg-[#050b14]" data-testid="landing-page">
      <Navbar />
      <main>
        <Hero />
        <About />
        <Features />
        <HowItWorks />
        <MLCapabilities />
        <Benefits />
        <DashboardPreview />
        <FAQ />
        <Contact />
      </main>
      <Footer />
    </div>
  );
}
