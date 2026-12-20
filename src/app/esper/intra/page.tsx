import SubpageLayout from "@/components/esper/SubpageLayout";

export const metadata = {
  title: "Intra School Awards - ESPER '27",
  description: "Celebrating scientific curiosity, invention, and creative talent within D.S. Senanayake College.",
  alternates: { canonical: "/esper/intra" },
  openGraph: {
    title: "Intra School Awards - ESPER '27",
    description: "Celebrating scientific curiosity, invention, and creative talent within D.S. Senanayake College.",
    url: "https://ssdssc.com/esper/intra",
    images: [{ url: "https://ssdssc.com/esper/og-image.jpg", width: 1200, height: 630, type: "image/jpeg", alt: "ESPER Awards '27 - Intra School Awards" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Intra School Awards - ESPER '27",
    description: "Celebrating scientific curiosity, invention, and creative talent within D.S. Senanayake College.",
    images: ["https://ssdssc.com/esper/og-image.jpg"],
  },
};

const intraAwards = [
  {
    title: "Best Young Inventor",
    category: "Intra School Award",
    image: "/esper/images/Daedalus.png",
    registerUrl: "/esper/intra/register?category=young-inventor",
  },
  {
    title: "Best Article Writer",
    category: "Intra School Award",
    image: "/esper/images/Eureka.png",
    registerUrl: "/esper/intra/register?category=article-writer",
  },
];

export default function IntraSchoolAwardsPage() {
  return (
    <SubpageLayout
      eyebrow="ESPER '27"
      title="Intra School Awards"
      description="Celebrating scientific curiosity, invention, and creative talent within D.S. Senanayake College."
      registerUrl="/esper/intra/register"
      rulesPdfUrl="/esper/Esper_Intra_School_Awards_Rules.pdf"
      awards={intraAwards}
    />
  );
}
