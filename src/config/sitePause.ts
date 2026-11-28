/**
 * Site-wide pause switch across all web pages.
 *
 * Enable in EITHER of two ways:
 * 1. Change `SITE_PAUSED` below from `false` to `true` and push, OR
 * 2. Set environment variable `SITE_PAUSED=true` in Vercel and redeploy.
 */
export const SITE_PAUSED = false;

export function isSitePaused(): boolean {
  return SITE_PAUSED || process.env.SITE_PAUSED === "true";
}
