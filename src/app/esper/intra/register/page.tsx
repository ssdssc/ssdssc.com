import EsperRegisterForm from "@/components/esper/EsperRegisterForm";

export const metadata = {
  title: "Register for Intra School Awards - ESPER '27",
  description: "Official registration portal for Intra School Awards at ESPER '27.",
  alternates: { canonical: "/esper/intra/register" },
  openGraph: {
    title: "Register for Intra School Awards - ESPER '27",
    description: "Official registration portal for Intra School Awards at ESPER '27.",
    url: "https://ssdssc.com/esper/intra/register",
    images: [{ url: "https://ssdssc.com/esper/og-image.jpg", width: 1200, height: 630, type: "image/jpeg", alt: "ESPER Awards '27" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Register for Intra School Awards - ESPER '27",
    description: "Official registration portal for Intra School Awards at ESPER '27.",
    images: ["https://ssdssc.com/esper/og-image.jpg"],
  },
};

export default function IntraSchoolRegisterPage() {
  return (
    <EsperRegisterForm
      type="intra"
      title="Intra School Awards"
      description="This form is strictly for official Science Union / Science Society representatives submitting on behalf of their school."
      rulesPdfUrl="/esper/Esper_Intra_School_Awards_Rules.pdf"
    />
  );
}
