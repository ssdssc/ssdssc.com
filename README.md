<div align="center">

<img src="public/esper/og-image.jpg" alt="ESPER Awards '27 Banner" width="100%" />

# Science Society of D.S. Senanayake College (`ssdssc.com`)

**Official Web Platform & ESPER Awards '27 Registration Portal**

[![Website](https://img.shields.io/badge/Website-ssdssc.com-d49326?style=for-the-badge&logo=vercel&logoColor=white)](https://ssdssc.com)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Storage_&_DB-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![CI](https://img.shields.io/github/actions/workflow/status/ssdssc/ssdssc.com/ci.yml?branch=main&style=for-the-badge&label=Typecheck)](https://github.com/ssdssc/ssdssc.com/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-MIT-ffd57e?style=for-the-badge)](LICENSE)

</div>

---

## Overview

`ssdssc.com` is the official web platform of the **Science Society of D.S. Senanayake College (SSDSSC)**, powering **ESPER Awards '27** — Sri Lanka's premier school science day and awards ceremony — along with companion Society event portals.

### Highlights
- **ESPER Awards '27 Showcase (`/esper`)** — Hero showcase, live countdown, award category marquee, past-event gallery, and venue details.
- **Category & Registration Portals** — Tailored forms with client/server validation, Google Drive link privacy verification (`/api/esper/verify-link`), live image/PDF upload previews, and dynamic research team member fields.
- **Automated Storage & Sync (`/api/esper/register`)** — Uploads school logos, contestant portraits, and submissions to Supabase Storage, persists registrations in Supabase Postgres, and syncs live rows to Google Sheets.
- **Observability** — Integrated with Vercel Web Analytics and Speed Insights.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Styling & Motion | Tailwind CSS v4, Framer Motion, Lenis Smooth Scroll |
| Database & Storage | Supabase (`@supabase/supabase-js`) |
| Email & Webhooks | Resend, Google Apps Script Webhook |
| Hosting & Metrics | Vercel, `@vercel/analytics`, `@vercel/speed-insights` |

---

## Routes

| Route | Purpose |
|---|---|
| `/esper` | ESPER Awards '27 landing page |
| `/esper/inter` & `/esper/inter/register` | Inter-School Awards overview & registration |
| `/esper/intra` & `/esper/intra/register` | Intra-School Awards overview & registration |
| `/esper/open` & `/esper/open/register` | Open Category Awards overview & registration |
| `/esper/popular/register` | Most Popular Science Union / Society registration |
| `/api/esper/register` | Multipart submission handler (Supabase + Google Sheets) |
| `/api/esper/verify-link` | Google Drive / Docs public access checker |

---

## Local Development

### Prerequisites
- **Node.js** `22.x`
- **npm**

### 1. Clone & install dependencies

```bash
git clone https://github.com/ssdssc/ssdssc.com.git
cd ssdssc.com
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

See [`.env.example`](.env.example) for the complete list (`ESPER_SUPABASE_URL`, `ESPER_SUPABASE_SERVICE_ROLE_KEY`, `ESPER_GOOGLE_SHEET_WEBHOOK_URL`, plus optional EVO/Resend keys).

### 3. Run the development server & checks

```bash
npm run dev        # Start local Next.js dev server
npm run typecheck  # Run TypeScript compiler check
npm run build      # Production build
```

---

## Project Structure

```text
ssdssc.com/
├── public/esper/              # Rulebooks, posters, OG banner, sponsor logos & videos
├── src/
│   ├── app/
│   │   ├── api/esper/         # Registration & Drive-link verification endpoints
│   │   ├── esper/             # ESPER '27 pages (inter, intra, open, popular)
│   │   └── layout.tsx         # Root layout, OG metadata, Analytics & Speed Insights
│   ├── components/
│   │   ├── common/            # Header, Footer, SponsorMarquee, SmoothScroll
│   │   └── esper/             # Hero, Countdown, Awards, Gallery, EsperRegisterForm
│   └── lib/                   # Shared server helpers (Google Drive verification, etc.)
├── supabase/                  # Database schema & setup SQL
└── vercel.json                # Redirects & PDF download headers
```

---

## Contributors

Thanks to everyone building and maintaining `ssdssc.com`:

- [@itsnelitha](https://github.com/itsnelitha) — Nelitha Priyawansha
- [@Sadaka-Wijerathna](https://github.com/Sadaka-Wijerathna) — Sadaka Wijerathna
- [@Rashaad1268](https://github.com/Rashaad1268)

---

## License

Licensed under the [MIT License](LICENSE). © 2026 Science Society of D.S. Senanayake College.
