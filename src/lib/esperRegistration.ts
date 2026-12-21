/**
 * Which ESPER '27 registration portals are closed.
 * Set a value back to false to reopen that portal (UI and API both read this).
 */
export const ESPER_REGISTRATION_CLOSED: Record<string, boolean> = {
  inter: true,
  intra: true,
  open: false,
  popular: true, // Most Popular Science Union is part of the Inter School Awards
};

export function isEsperRegistrationClosed(type: string | undefined | null): boolean {
  return !!type && ESPER_REGISTRATION_CLOSED[type.toLowerCase()] === true;
}

/** The registration type a register URL belongs to, e.g. "/esper/inter/register?..." → "inter". */
export function registrationTypeFromHref(href: string): string | null {
  const match = href.match(/^\/esper\/(inter|intra|open)\/register/);
  return match ? match[1] : null;
}
