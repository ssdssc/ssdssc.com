/**
 * When each ESPER '27 registration portal closes (UI and API both read this).
 * - A date string: open until that moment, closed after it.
 * - true: closed now. false: open with no closing time.
 */
const ESPER_REGISTRATION_CLOSES: Record<string, string | boolean> = {
  // Open until the end of 30 December 2026, Sri Lanka time
  inter: "2026-12-31T00:00:00+05:30",
  intra: "2026-12-31T00:00:00+05:30",
  open: false,
  popular: "2026-12-31T00:00:00+05:30", // Most Popular Science Union is part of the Inter School Awards
};

export function isEsperRegistrationClosed(type: string | undefined | null): boolean {
  if (!type) return false;
  const closes = ESPER_REGISTRATION_CLOSES[type.toLowerCase()];
  if (typeof closes === "string") return Date.now() >= new Date(closes).getTime();
  return closes === true;
}

/** The registration type a register URL belongs to, e.g. "/esper/inter/register?..." → "inter". */
export function registrationTypeFromHref(href: string): string | null {
  const match = href.match(/^\/esper\/(inter|intra|open)\/register/);
  return match ? match[1] : null;
}
