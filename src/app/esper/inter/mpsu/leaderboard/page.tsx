import type { Metadata } from "next";
import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import Leaderboard from "@/components/esper/mpsu/Leaderboard";

const title = "Most Popular Science Union Leaderboard - ESPER '27";
const description = "Live scores for the Most Popular Science Union of the Year award at ESPER Awards '27.";
const images = [{ url: "https://ssdssc.com/esper/og-image.jpg", width: 1200, height: 630, type: "image/jpeg", alt: "ESPER Awards '27" }];

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/esper/inter/mpsu/leaderboard" },
  openGraph: { title, description, url: "https://ssdssc.com/esper/inter/mpsu/leaderboard", images },
  twitter: { card: "summary_large_image", title, description, images: ["https://ssdssc.com/esper/og-image.jpg"] },
};

export default function MpsuLeaderboardPage() {
  return (
    <div className="min-h-screen bg-[#070707] text-white flex flex-col selection:bg-[#ffd57e]/30 selection:text-[#ffd57e]">
      <Header />
      <main className="w-full max-w-[860px] mx-auto px-5 pt-32 md:pt-40 pb-20 flex-1 box-border">
        <Leaderboard />
      </main>
      <Footer />
    </div>
  );
}
