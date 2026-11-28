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
    <div className="fixed inset-0 z-[9999] flex h-[100dvh] w-screen select-text items-center justify-center overflow-hidden bg-black text-[#eeeeee] selection:bg-[#79ffe1] selection:text-black">
      <p
        className="px-4 text-center text-[21px] sm:text-[22px] font-normal tracking-normal text-[#eeeeee] selection:bg-[#79ffe1] selection:text-black"
        style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
      >
        This deployment is temporarily paused
      </p>

      <span
        className="fixed bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[13px] font-normal text-[#777777] selection:bg-[#79ffe1] selection:text-black"
        style={{
          fontFamily:
            'Consolas, ui-monospace, SFMono-Regular, Menlo, Monaco, "Courier New", monospace',
        }}
      >
        {vercelId}
      </span>
    </div>
  );
}
