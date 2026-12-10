# RozNaam

**AI Voice & Paper Register Udhaar Ledger for Pakistani Kiryana & Retail Merchants**

RozNaam modernizes the traditional Pakistani *bahi-khata* without forcing shopkeepers into complex accounting forms. Speak naturally in Urdu, Punjabi, or Roman Urdu, snap a photo of a handwritten paper register page, or type a quick note—**Gemini 2.5 Flash** extracts structured customer transactions into an editable review card before a single rupee changes in the ledger.

Live deployment: `https://roznaam.pages.dev`

---

## Core Features

- **Bol Kar Likhein (Voice Capture)**: Native Web Audio `MediaRecorder` + live `AnalyserNode` acoustic level bars. Understands spoken Urdu, Punjabi, Roman Urdu, and Pakistani PKR number phrasing (e.g., *dhai so*, *saarhe paanch so*, *dedh hazaar*).
- **Paper Khata Photo Scan**: Camera/gallery upload with client-side HTML5 Canvas resize and compression before sending to Gemini 2.5 Flash; supports multi-row handwritten register extraction.
- **Typed Urdu / Roman Urdu Entry**: Instant text parsing plus 1-tap demo phrases for rapid testing.
- **Human-in-the-Loop Financial Safety**: AI never mutates balances directly. Every extraction opens an editable **Review & Confirm Entry** card showing transcript, confidence notes, customer match status, and live recalculated `Current -> Projected` balances.
- **Smart Pakistani Customer Matching**: Normalizes honorifics (`bhai`, `sb`, `sahab`, `ustad`, `haji`, `tailor`) to prevent duplicate accounts while flagging new customers clearly.
- **One-Tap Polite WhatsApp Reminders**: Generates `https://wa.me/{923XXXXXXXXX}?text=...` deep links with respectful Roman Urdu balance messages.
- **Fast Offline-Ready Persistence**: Customer accounts, transaction history, and settings persist locally in `localStorage` (`roznaam_customers_v1`, `roznaam_transactions_v1`, `roznaam_settings_v1`).
- **Zero-Key-Leakage Proxy Architecture**: Production AI requests route through a same-origin Cloudflare Pages Function (`POST /api/gemini`) backed by `context.env.GEMINI_API_KEY`, with an optional personal API key override in Settings.
- **Modern Bahi-Khata Mobile-First PWA**: Responsive `< 840px` thumb-zone dock (`env(safe-area-inset-bottom)`) and `>= 840px` 2-column merchant studio with tabular PKR formatting (`Rs. 1,890`).

---

## Tech Stack

- **Frontend**: React 19, TypeScript (strict mode), Vite 6, Tailwind CSS v4, Lucide React
- **AI Model**: Google Gemini 2.5 Flash (`gemini-2.5-flash`) with strict JSON schema output
- **Serverless Proxy & Hosting**: Cloudflare Pages + Cloudflare Pages Functions (`functions/api/gemini.js`)
- **Testing**: Vitest, jsdom, React Testing Library, and Node `node:test`

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start Vite dev server
npm run dev
```

### AI Connection Options in Local Dev

1. **Cloudflare Pages Function locally (recommended)**:
   Set `GEMINI_API_KEY` in `.dev.vars`, build, and run with Wrangler:
   ```bash
   npm run build
   npx wrangler pages dev dist
   ```
2. **Direct client dev fallback**:
   Create `.env.local` with `VITE_GEMINI_API_KEY=your_key_here`, then disable proxy mode in the in-app **Settings** modal (or paste a personal key directly in Settings).

---

## Testing & Verification

```bash
# Strict TypeScript check
npm run typecheck

# Unit, service, component & E2E integration tests (Vitest + RTL)
npm test

# Cloudflare Pages Function proxy tests (Node test runner)
npm run test:proxy

# Production build (verifies dist/_redirects SPA fallback)
npm run build
```

---

## Cloudflare Pages Deployment

```bash
# Build production bundle
npm run build

# Deploy static bundle + functions/api/gemini.js to Cloudflare Pages
npx wrangler pages deploy dist --project-name=roznaam
```

Set the encrypted `GEMINI_API_KEY` secret in Cloudflare Pages:

```bash
npx wrangler pages secret put GEMINI_API_KEY --project-name=roznaam
```
