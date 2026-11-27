import HeroSection from "@/components/esper/HeroSection";
import DeranaSection from "@/components/esper/DeranaSection";
import CountdownSection from "@/components/esper/CountdownSection";
import AwardsSection from "@/components/esper/AwardsSection";
import PopularBannerSection from "@/components/esper/PopularBannerSection";
import VenueSection from "@/components/esper/VenueSection";
import ConcludedSection from "@/components/esper/ConcludedSection";
import Footer from "@/components/common/Footer";

export const metadata = {
  title: "ESPER Awards '27 - Sri Lanka's Premier Science Day",
  description: "The Pinnacle of School Science Excellence organized by the Science Society of D.S. Senanayake College.",
  openGraph: {
    title: "ESPER Awards '27 - Sri Lanka's Premier Science Day",
    description: "The Pinnacle of School Science Excellence organized by the Science Society of D.S. Senanayake College.",
    url: "https://ssdssc.com/esper",
    images: [{ url: "https://ssdssc.com/esper/og-image.jpg", width: 1200, height: 630, type: "image/jpeg", alt: "ESPER Awards '27" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "ESPER Awards '27 - Sri Lanka's Premier Science Day",
    description: "The Pinnacle of School Science Excellence organized by the Science Society of D.S. Senanayake College.",
    images: ["https://ssdssc.com/esper/og-image.jpg"],
  },
};

export default function EsperHomePage() {
  return (
    <main className="min-h-screen bg-[#070707] text-white flex flex-col selection:bg-[#ffd57e]/30 selection:text-[#ffd57e]">
      <HeroSection />
      <CountdownSection />
      <AwardsSection />
      <PopularBannerSection />
      <ConcludedSection />
      <VenueSection />
      <DeranaSection />
      <Footer />
    </main>
  );
}
