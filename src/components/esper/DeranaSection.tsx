"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";

export default function DeranaSection() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play();
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  return (
    <section className="w-full max-w-[1160px] mx-auto px-4 py-16 md:py-24 box-border relative z-10 flex flex-col items-center text-center">
      <motion.div
        initial={{ opacity: 0, y: 35 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ type: "spring", stiffness: 360, damping: 60, mass: 0.5 }}
        className="flex flex-col items-center text-center gap-3 mb-8"
      >
        <span className="font-['Nebula',sans-serif] text-[12px] tracking-[0.22em] uppercase text-[#ffd57e]">
          BROADCAST FEATURE
        </span>
        <h2 className="font-['Constantine',serif] text-3xl sm:text-4xl md:text-5xl text-white tracking-[0.02em] font-normal">
          Esper &apos;26 featured at Ada Derana 24
        </h2>
        <p className="font-['Plus_Jakarta_Sans',sans-serif] text-base md:text-lg text-white/75 max-w-2xl">
          Watch the special feature highlighting Sri Lanka’s premier school science day celebration.
        </p>
      </motion.div>

      {/* Video Outer Bezel Container */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 25 }}
        whileInView={{ opacity: 1, scale: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ type: "spring", stiffness: 360, damping: 60, mass: 0.5, delay: 0.15 }}
        className="relative w-full max-w-[1020px] p-[8px] sm:p-[10px] rounded-[26px] sm:rounded-[28px] shadow-[0_24px_70px_rgba(0,0,0,0.92)] bg-gradient-to-b from-[#232326] via-[#141416] to-[#0b0b0c] overflow-hidden group"
      >
        {/* Top Thick Bezel Specular Gold & White Light */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[12px] bg-[linear-gradient(90deg,transparent_10%,rgba(212,147,38,0.45)_32%,rgba(255,216,133,0.92)_44%,rgba(255,252,240,0.98)_50%,rgba(255,216,133,0.92)_56%,rgba(212,147,38,0.45)_68%,transparent_90%)] blur-[2px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[52%] h-[2px] bg-gradient-to-r from-transparent via-white/90 to-transparent"
        />

        {/* Inner Video Frame */}
        <div className="relative w-full aspect-video rounded-[18px] sm:rounded-[20px] overflow-hidden bg-[#080808] ring-1 ring-black/60">
          <video
            ref={videoRef}
            src="/esper/images/u8envoaruzs1o3fwmebitz5gdu.mp4"
            poster="/esper/images/rn7xmdm9kyhctv4im7cq2ylj0.png"
            preload="none"
            playsInline
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            className="w-full h-full object-cover block cursor-pointer"
            onClick={togglePlay}
          />

          {/* Subtle Bottom Vignette */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 z-10 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />

          {/* Center Play / Stop Button Overlay */}
          <div
            onClick={togglePlay}
            className={`absolute inset-0 z-20 flex items-center justify-center cursor-pointer transition-opacity duration-200 ${
              isPlaying
                ? "bg-transparent opacity-0 group-hover:opacity-100"
                : "bg-black/5 opacity-100"
            }`}
          >
            <motion.button
              type="button"
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.95 }}
              aria-label={isPlaying ? "Pause Video" : "Play Video"}
              className="p-3 sm:p-3.5 rounded-full bg-white/25 border border-white/25 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.45)] cursor-pointer"
            >
              <span className="w-10 h-10 sm:w-11 sm:h-11 md:w-12 md:h-12 rounded-full bg-gradient-to-b from-[#ffd885] via-[#d49326] to-[#a66e0a] flex items-center justify-center shadow-[inset_0px_1px_5px_rgba(0,0,0,0.25),0_4px_16px_rgba(212,147,38,0.45)] hover:brightness-110 transition-all duration-200">
                {isPlaying ? (
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="w-6 h-6 sm:w-7 sm:h-7 text-black"
                  >
                    <rect x="6" y="4.5" width="4.5" height="15" rx="1.2" />
                    <rect x="13.5" y="4.5" width="4.5" height="15" rx="1.2" />
                  </svg>
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="w-6 h-6 sm:w-7 sm:h-7 text-black translate-x-0.5"
                  >
                    <path d="M7 4.5v15l12-7.5z" />
                  </svg>
                )}
              </span>
            </motion.button>
          </div>

          {/* Bottom-left Watch The Full Episode Pill (always visible, matching reference) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePlay();
            }}
            className="absolute bottom-4 left-4 sm:bottom-6 sm:left-6 z-30 inline-flex items-center justify-center font-['Nebula',sans-serif] text-[11px] sm:text-[13px] tracking-[0.08em] uppercase text-black font-semibold px-6 sm:px-7 py-2.5 sm:py-3 rounded-full bg-gradient-to-b from-[#ffd885] via-[#d49326] to-[#a66e0a] shadow-[inset_0px_1px_5px_rgba(0,0,0,0.25),0_4px_16px_rgba(212,147,38,0.4)] hover:brightness-110 transition-all duration-200 cursor-pointer"
          >
            Watch The Full Episode
          </button>
        </div>
      </motion.div>
    </section>
  );
}
