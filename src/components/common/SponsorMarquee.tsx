"use client";

interface Sponsor {
  name: string;
  src: string;
  height: number;
}

const sponsors: Sponsor[] = [
  { name: "SLT Mobitel", src: "/esper/images/slt_mobitel.png", height: 38 },
  { name: "Janindu Leelananda Physics", src: "/esper/images/janindu_leelananda_physics.png", height: 36 },
  { name: "ESOFT", src: "/esper/images/esoft_hd.png", height: 38 },
  { name: "Ada Derana 24", src: "/esper/images/ada_derana_24.png", height: 38 },
  { name: "Sirasa TV", src: "/esper/images/sirasa_tv.png", height: 40 },
  { name: "Helakuru", src: "/esper/images/helakuru.webp", height: 36 },
  { name: "Digitized.lk", src: "/esper/images/digitized_lk.png", height: 36 },
  { name: "Events Avenue", src: "/esper/images/events_avenue.png", height: 36 },
  { name: "IEEE Sri Lanka Section", src: "/esper/images/ieee_sri_lanka.png", height: 48 },
  { name: "ESPER Awards", src: "/esper/images/esper_awards.png", height: 38 },
  { name: "ESOFT", src: "/esper/images/esoft_metro_campus.png", height: 38 },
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
