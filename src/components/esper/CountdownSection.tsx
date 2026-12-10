"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";

const TARGET_DATE = new Date("2027-01-26T00:00:00+05:30");

function getTimeLeft(target: Date) {
  const diff = target.getTime() - Date.now();
  if (diff <= 0) return { days: 0, hours: 0, mins: 0, secs: 0 };
  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
    mins: Math.floor((diff / (1000 * 60)) % 60),
    secs: Math.floor((diff / 1000) % 60),
  };
}

export default function CountdownSection() {
  const [timeLeft, setTimeLeft] = useState<{
    days: number;
    hours: number;
    mins: number;
    secs: number;
  } | null>(null);

  useEffect(() => {
    const update = () => setTimeLeft(getTimeLeft(TARGET_DATE));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);

  const pad = (n: number) => String(n).padStart(2, "0");

  const counterBlocks = [
    { label: "DAYS", value: timeLeft ? pad(timeLeft.days) : "--" },
    { label: "HOURS", value: timeLeft ? pad(timeLeft.hours) : "--" },
    { label: "MINS", value: timeLeft ? pad(timeLeft.mins) : "--" },
    { label: "SECS", value: timeLeft ? pad(timeLeft.secs) : "--" },
  ];

  return (
    <section id="esper27-coming-soon" className="w-full max-w-[1160px] mx-auto px-4 py-16 md:py-24 box-border relative z-10">
      <div className="flex flex-col md:flex-row items-center justify-between gap-10 md:gap-16">
        {/* Left Column: Heading & Countdown */}
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ type: "spring", stiffness: 360, damping: 60, mass: 0.5 }}
          className="flex-1 flex flex-col items-center md:items-start text-center md:text-left gap-4"
        >
          <span className="font-['Constantine',serif] text-xl md:text-2xl tracking-[0.14em] uppercase text-[#ffd57e] drop-shadow-[0_0_16px_rgba(255,213,126,0.3)]">
            ESPER Awards &apos;27
          </span>
          <h2 className="font-['Nebula',sans-serif] text-4xl sm:text-5xl md:text-6xl text-white tracking-[0.08em] uppercase leading-tight">
            COMING SOON
          </h2>
          <p className="font-['Plus_Jakarta_Sans',sans-serif] text-base md:text-lg text-white/75 max-w-md">
            Prepare for the next chapter of school science excellence.
          </p>

          {/* Countdown Grid - Pending Date Announcement */}
          <div className="grid grid-cols-4 gap-3 md:gap-4 mt-4 w-full max-w-[420px]">
            {counterBlocks.map((block) => (
              <motion.div
                key={block.label}
                className="flex flex-col items-center justify-center"
              >
                <span className="font-['Nebula',sans-serif] text-2xl sm:text-3xl md:text-4xl text-[#ffd57e] leading-none mb-1" style={{ display: "inline-block", transform: "scaleY(1.6)", transformOrigin: "center" }}>
                  {block.value}
                </span>
                <span className="font-['Nebula',sans-serif] text-[9px] md:text-[10px] tracking-[0.18em] uppercase text-white/65">
                  {block.label}
                </span>
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* Right Column: Poster Image */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 30 }}
          whileInView={{ opacity: 1, scale: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ type: "spring", stiffness: 360, damping: 60, mass: 0.5, delay: 0.15 }}
          className="w-full max-w-[360px] sm:max-w-[420px] md:max-w-[460px] lg:max-w-[490px] rounded-[32px] sm:rounded-[40px] overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.8)] bg-black"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/esper/Esper coming soon.png"
            alt="Esper '27 Coming Soon"
            className="w-full h-auto object-cover block"
            loading="lazy"
          />
        </motion.div>
      </div>
    </section>
  );
}
