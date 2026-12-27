import type { Metadata } from "next";
import TshirtPage from "@/components/tshirt/TshirtPage";

const title = "Science Society T-shirt pre-order | D. S. Senanayake College";
const description = "See the Science Society polo in 3D and pre-order yours. For students of D. S. Senanayake College, Colombo 07.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "https://ssdssc.com/tshirt" },
  icons: { icon: "/ssdssc/favicon-32x32.png", shortcut: "/ssdssc/favicon.ico", apple: "/ssdssc/apple-touch-icon.png" },
  openGraph: { title, description, url: "https://ssdssc.com/tshirt", siteName: "Science Society DSSC", type: "website", images: [{ url: "https://ssdssc.com/tshirt/og.jpg", width: 1200, height: 630, alt: "The black and gold Science Society polo" }] },
  twitter: { card: "summary_large_image", title, description, images: ["https://ssdssc.com/tshirt/og.jpg"] },
};

export default function Page() {
  return <TshirtPage />;
}
