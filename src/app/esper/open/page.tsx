import SubpageLayout from "@/components/esper/SubpageLayout";

export const metadata = {
  title: "Open Awards - ESPER '27",
  description: "Recognizing visionaries, filmmakers, photographers, and builders pushing boundaries beyond schools.",
  alternates: { canonical: "/esper/open" },
  openGraph: {
    title: "Open Awards - ESPER '27",
    description: "Recognizing visionaries, filmmakers, photographers, and builders pushing boundaries beyond schools.",
    url: "https://ssdssc.com/esper/open",
    images: [{ url: "https://ssdssc.com/esper/og-image.jpg", width: 1200, height: 630, type: "image/jpeg", alt: "ESPER Awards '27 - Open Awards" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Open Awards - ESPER '27",
    description: "Recognizing visionaries, filmmakers, photographers, and builders pushing boundaries beyond schools.",
    images: ["https://ssdssc.com/esper/og-image.jpg"],
  },
};

const openAwards = [
  {
    title: "Best Short Film",
    category: "Open Category Award",
    image: "/esper/images/Best short film of the year.png",
    registerUrl: "/esper/open/register?category=short-film",
  },
  {
    title: "Scientific Photographer",
    category: "Open Category Award",
    image: "/esper/images/Opticos.png",
    registerUrl: "/esper/open/register?category=photographer",
  },
  {
    title: "Mythbusters Competition",
    category: "Open Category Award",
    image: "/esper/images/Debunked.png",
    registerUrl: "/esper/open/register?category=build-team",
  },
];

export default function OpenAwardsPage() {
  return (
    <SubpageLayout
      eyebrow="ESPER '27"
      title="Open Awards"
      description="Recognizing visionaries, filmmakers, photographers, and builders pushing boundaries beyond schools."
      registerUrl="/esper/open/register"
      rulesPdfUrl="/esper/Esper_Open_Awards_Rules.pdf"
      awards={openAwards}
    />
  );
}
