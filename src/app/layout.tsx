import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";
import "lenis/dist/lenis.css";
import SmoothScroll from "@/components/common/SmoothScroll";

export const metadata: Metadata = {
  title: "ESPER Awards '27 - Sri Lanka's Premier Science Day",
  description: "The Pinnacle of School Science Excellence organized by the Science Society of D.S. Senanayake College.",
  metadataBase: new URL("https://ssdssc.com"),
  icons: {
    icon: [
      {
        url: "/esper/favicon_esper.png",
        type: "image/png",
      },
    ],
    apple: "/esper/favicon_esper.png",
    shortcut: "/esper/favicon_esper.png",
  },
  openGraph: {
    title: "ESPER Awards '27 - Sri Lanka's Premier Science Day",
    description: "The Pinnacle of School Science Excellence organized by the Science Society of D.S. Senanayake College.",
    url: "https://ssdssc.com/esper",
    siteName: "ESPER Awards",
    images: [
      {
        url: "https://ssdssc.com/esper/og-image.jpg",
        width: 1200,
        height: 630,
        type: "image/jpeg",
        alt: "ESPER Awards '27",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ESPER Awards '27 - Sri Lanka's Premier Science Day",
    description: "The Pinnacle of School Science Excellence organized by the Science Society of D.S. Senanayake College.",
    images: ["https://ssdssc.com/esper/og-image.jpg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full bg-[#070707] text-white">
      <body className="min-h-full flex flex-col bg-[#070707] text-white antialiased">
        <SmoothScroll />
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
