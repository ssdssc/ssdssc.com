import EsperRegisterForm from "@/components/esper/EsperRegisterForm";

export const metadata = {
  title: "Register for Popular Awards - ESPER '27",
  description: "Official registration portal for Most Popular Awards at ESPER '27.",
  openGraph: {
    title: "Register for Popular Awards - ESPER '27",
    description: "Official registration portal for Most Popular Awards at ESPER '27.",
    url: "https://ssdssc.com/esper/popular/register",
    images: [{ url: "https://ssdssc.com/esper/og-image.jpg", width: 1200, height: 630, type: "image/jpeg", alt: "ESPER Awards '27" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Register for Popular Awards - ESPER '27",
    description: "Official registration portal for Most Popular Awards at ESPER '27.",
    images: ["https://ssdssc.com/esper/og-image.jpg"],
  },
};

export default function PopularRegisterPage() {
  return (
    <EsperRegisterForm
      type="popular"
      title="Popular Awards"
      description="This form is strictly for official Science Union / Science Society representatives submitting on behalf of their school."
    />
  );
}
