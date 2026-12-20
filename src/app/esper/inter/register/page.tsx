import EsperRegisterForm from "@/components/esper/EsperRegisterForm";

export const metadata = {
  title: "Register for Inter School Awards - ESPER '27",
  description: "Official registration portal for Inter School Awards at ESPER '27.",
  alternates: { canonical: "/esper/inter/register" },
  openGraph: {
    title: "Register for Inter School Awards - ESPER '27",
    description: "Official registration portal for Inter School Awards at ESPER '27.",
    url: "https://ssdssc.com/esper/inter/register",
    images: [{ url: "https://ssdssc.com/esper/og-image.jpg", width: 1200, height: 630, type: "image/jpeg", alt: "ESPER Awards '27" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Register for Inter School Awards - ESPER '27",
    description: "Official registration portal for Inter School Awards at ESPER '27.",
    images: ["https://ssdssc.com/esper/og-image.jpg"],
  },
};

export default function InterSchoolRegisterPage() {
  return (
    <EsperRegisterForm
      type="inter"
      title="Inter School Awards"
      description="This form is strictly for official Science Union / Science Society representatives submitting on behalf of their school."
      rulesPdfUrl="/esper/Esper_Inter_School_Awards_Rules.pdf"
    />
  );
}
