import type { Metadata } from "next";
import MpsuAdmin from "@/components/esper/mpsu/MpsuAdmin";

export const metadata: Metadata = {
  title: "Leaderboard admin - ESPER '27",
  description: "For the organisers of the Most Popular Science Union award.",
  robots: { index: false, follow: false },
};

export default function MpsuAdminPage() {
  return <MpsuAdmin />;
}
