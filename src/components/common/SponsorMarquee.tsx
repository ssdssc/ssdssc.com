"use client";

interface Sponsor {
  name: string;
  src: string;
  height: number;
}

const sponsors: Sponsor[] = [
  { name: "CCC Events", src: "/esper/images/ccc_events.png", height: 40 },
  { name: "Quadrangle", src: "/esper/images/quadrangle_media.png", height: 40 },
  { name: "FT Event Production", src: "/esper/images/ft_event_production.png", height: 40 },
  { name: "Janindu Leelananda", src: "/esper/images/janindu_leelananda_w.png", height: 40 },
  { name: "TV Derana", src: "/esper/images/tv_derana_sponsor.jpg", height: 40 },
  { name: "W.P.S", src: "/esper/images/wps_1989.jpeg", height: 40 },
  { name: "EFL", src: "/esper/images/efl_sponsor.png", height: 40 },
  { name: "On Point Chemistry", src: "/esper/images/on_point_chemistry.jpeg", height: 40 },
  { name: "Althia", src: "/esper/images/althia_sponsor.png", height: 40 },
  { name: "AIBS", src: "/esper/images/1Asset White.png", height: 40 },
  { name: "IIT", src: "/esper/images/Phase 1 - Tier 3.png", height: 40 },
  { name: "SLT-MOBITEL", src: "/esper/images/SLTMOBITEL - Gold Sponsor PNG.png", height: 40 },
  { name: "TV Supreme", src: "/esper/images/TV Supreme logo with background final.png", height: 40 },
];

export default function SponsorMarquee() {
  // Duplicate for seamless infinite marquee loop
  const marqueeList = [...sponsors, ...sponsors];

  return (
    <div className="w-full max-w-[1440px] mx-auto py-3 z-10 overflow-hidden relative [mask-image:linear-gradient(to_right,transparent_0%,black_18%,black_82%,transparent_100%)]">
      {/* Infinite sliding track - equal trailing padding keeps the -50% loop gap identical */}
      <div className="animate-sponsors-scroll flex items-center gap-20 sm:gap-28 md:gap-36 lg:gap-40 pr-20 sm:pr-28 md:pr-36 lg:pr-40">
        {marqueeList.map((item, idx) => (
          <div
            key={idx}
            className="flex-shrink-0 flex items-center justify-center opacity-85 hover:opacity-100 transition-opacity duration-200"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.src}
              alt={item.name}
              style={{ height: `${item.height}px` }}
              className="w-auto max-w-[200px] object-contain block"
              loading="lazy"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
