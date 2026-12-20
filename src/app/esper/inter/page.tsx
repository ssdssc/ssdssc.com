import SubpageLayout from "@/components/esper/SubpageLayout";

export const metadata = {
  title: "Inter School Awards - ESPER '27",
  description: "Honouring the finest school science innovators, researchers, and creators across Sri Lanka.",
  alternates: { canonical: "/esper/inter" },
  openGraph: {
    title: "Inter School Awards - ESPER '27",
    description: "Honouring the finest school science innovators, researchers, and creators across Sri Lanka.",
    url: "https://ssdssc.com/esper/inter",
    images: [{ url: "https://ssdssc.com/esper/og-image.jpg", width: 1200, height: 630, type: "image/jpeg", alt: "ESPER Awards '27 - Inter School Awards" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Inter School Awards - ESPER '27",
    description: "Honouring the finest school science innovators, researchers, and creators across Sri Lanka.",
    images: ["https://ssdssc.com/esper/og-image.jpg"],
  },
};

const interAwards = [
  {
    title: "Graphic Designer",
    category: "Inter School Award",
    image: "/esper/images/Aesthetikos.png",
    registerUrl: "/esper/inter/register?category=graphic-designer",
  },
  {
    title: "Best Research Team",
    category: "Inter School Award",
    image: "/esper/images/Agora.png",
    registerUrl: "/esper/inter/register?category=research-team",
  },
  {
    title: "Most Popular Science Union",
    category: "Inter School Award",
    image: "/esper/images/most popular science union.png",
    registerUrl: "/esper/inter/register?category=popular-union",
  },
  {
    title: "Best Article Writer",
    category: "Inter School Award",
    image: "/esper/images/Eureka.png",
    registerUrl: "/esper/inter/register?category=article-writer",
  },
  {
    title: "EDU Coder",
    category: "Inter School Award",
    image: "/esper/images/Algorithmos.png",
    registerUrl: "/esper/inter/register?category=edu-coder",
  },
];

export default function InterSchoolAwardsPage() {
  return (
    <SubpageLayout
      eyebrow="ESPER '27"
      title="Inter School Awards"
      description="Honouring the finest school science innovators, researchers, and creators across Sri Lanka."
      registerUrl="/esper/inter/register"
      rulesPdfUrl="/esper/Esper_Inter_School_Awards_Rules.pdf"
      awards={interAwards}
    />
  );
}
