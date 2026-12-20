import EsperRegisterForm from "@/components/esper/EsperRegisterForm";

export const metadata = {
  title: "Register for Open Awards - ESPER '27",
  description: "Official registration portal for Open Awards at ESPER '27.",
  alternates: { canonical: "/esper/open/register" },
  openGraph: {
    title: "Register for Open Awards - ESPER '27",
    description: "Official registration portal for Open Awards at ESPER '27.",
    url: "https://ssdssc.com/esper/open/register",
    images: [{ url: "https://ssdssc.com/esper/og-image.jpg", width: 1200, height: 630, type: "image/jpeg", alt: "ESPER Awards '27" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Register for Open Awards - ESPER '27",
    description: "Official registration portal for Open Awards at ESPER '27.",
    images: ["https://ssdssc.com/esper/og-image.jpg"],
  },
};

export default function OpenRegisterPage() {
  return (
    <EsperRegisterForm
      type="open"
      title="Open Awards"
      description="Registration for the ESPER Open Awards competition categories."
      rulesPdfUrl="/esper/Esper_Open_Awards_Rules.pdf"
    />
  );
}
