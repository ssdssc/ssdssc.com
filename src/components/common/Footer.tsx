export default function Footer() {
  const currentYear = 2026;

  return (
    <footer className="w-full border-t border-white/[0.08] bg-[#070707] py-8 px-6 md:px-12 mt-auto">
      <nav
        aria-label="SSDSSC events"
        className="max-w-[1320px] mx-auto mb-6 flex flex-wrap items-center justify-center md:justify-start gap-x-6 gap-y-2 text-sm text-white/70"
      >
        <span className="text-white/50">SSDSSC Events:</span>
        <a href="/esper" className="hover:text-[#ffd57e] transition-colors">ESPER Awards &apos;27</a>
        <a href="/evo" className="hover:text-[#ffd57e] transition-colors">Evolvion Quiz Eve</a>
        <a href="/igniterc" className="hover:text-[#ffd57e] transition-colors">IgniteRC RC Car Showdown</a>
      </nav>
      <div className="max-w-[1320px] mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-left text-sm text-white/70">
        <div className="flex flex-wrap items-center justify-center md:justify-start gap-1.5">
          <span>Created by</span>
          <a
            href="https://deera.cc/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-white font-medium underline underline-offset-4 hover:text-[#ffd57e] transition-colors"
          >
            Deera
          </a>
          <span className="text-white/40 mx-1">|</span>
          <span>Re-Designed by</span>
          <a
            href="https://frametoque.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-white font-medium underline underline-offset-4 hover:text-[#ffd57e] transition-colors"
          >
            Frametoque Digital
          </a>
        </div>

        <div className="text-white/80">
          <p>© {currentYear} SSDSSC. All Rights Reserved.</p>
        </div>
      </div>
    </footer>
  );
}
