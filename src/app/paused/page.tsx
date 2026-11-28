import type { Metadata } from "next";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Deployment Paused",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function PausedPage() {
  const hdrs = await headers();
  const vercelId = hdrs.get("x-vercel-id") || "sin1::9fvxx-1795864052357-1478960815f1";

  return (
    <div
      className="fixed inset-0 z-[9999] flex h-[100dvh] w-screen select-none items-center justify-center overflow-hidden bg-black text-white"
      style={{
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, sans-serif',
      }}
    >
      <p className="px-4 text-center text-[17px] sm:text-[18px] font-normal tracking-normal text-[#ededed]">
        This deployment is temporarily paused
      </p>

      <span className="fixed bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[12px] text-[#737373]">
        {vercelId}
      </span>
    </div>
  );
}
