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
  alternates: { canonical: "/esper" },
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

const organization = {
  "@type": "Organization",
  "@id": "https://ssdssc.com/#organization",
  name: "Science Society of D.S. Senanayake College",
  alternateName: "SSDSSC",
  url: "https://ssdssc.com/esper",
  logo: "https://ssdssc.com/esper/favicon_esper.png",
};

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    organization,
    {
      "@type": "WebSite",
      "@id": "https://ssdssc.com/#website",
      name: "SSDSSC",
      url: "https://ssdssc.com/esper",
      publisher: { "@id": "https://ssdssc.com/#organization" },
    },
    {
      "@type": "Event",
      name: "ESPER Awards '27",
      description:
        "The Pinnacle of School Science Excellence organized by the Science Society of D.S. Senanayake College.",
      url: "https://ssdssc.com/esper",
      image: "https://ssdssc.com/esper/og-image.jpg",
      startDate: "2027-01-26T00:00:00+05:30",
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: {
        "@type": "Place",
        name: "Monarch Imperial",
        address: { "@type": "PostalAddress", addressCountry: "LK" },
      },
      organizer: { "@id": "https://ssdssc.com/#organization" },
    },
  ],
};

export default function EsperHomePage() {
  return (
    <main className="min-h-screen bg-[#070707] text-white flex flex-col selection:bg-[#ffd57e]/30 selection:text-[#ffd57e]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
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
