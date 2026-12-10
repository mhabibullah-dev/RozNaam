# PLAN.md — RozNaam Implementation Tracker (React + Vite + Tailwind + Cloudflare Pages)

Status legend: `[x]` Done · `[-]` In Progress · `[ ]` Pending

---

## Phase 1: Pivot Scaffold & Cloudflare Proxy — COMPLETE

- [x] Update `AGENTS.md` — Engineering & Design Constitution for React 19 + TypeScript (strict) + Vite 6 + Tailwind CSS v4 + Cloudflare Pages
- [x] Update `PLAN.md` — 5-phase implementation tracker for the modern web stack
- [x] Remove legacy Flutter files and scaffold React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Lucide React + Vitest + React Testing Library (`package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `public/manifest.json`, `public/_redirects`, `src/index.css`, `src/test/setup.ts`)
- [x] Implement `functions/api/gemini.js` Cloudflare Pages Function (reads `context.env.GEMINI_API_KEY`, CORS preflight, payload validation, key-scrubbed error handling)
- [x] Implement and pass `functions/api/gemini.test.mjs` (`node --test functions/api/gemini.test.mjs` — 8/8 tests passing)
- [x] Verify baseline `npm install`, `npm run typecheck`, and `npm run build` (confirming `dist/_redirects`)

---

## Phase 2: Core Domain, Local Storage & AI Services — COMPLETE

- [x] Define strict TypeScript domain types in `src/types/ledger.ts` (`Customer`, `Transaction`, `TransactionSource`, `TransactionType`, `LedgerFilter`, `GeminiConnectionMode`, `ParsedTransactionDraft`, `ParsedEntryResult`, `ApiSettings`) with zero `any`
- [x] Implement utilities in `src/utils/format.ts`:
  - `formatPkr` (`Rs. 1,890` via `Intl.NumberFormat('en-US')`) & merchant-friendly `formatRelativeDate`
  - Pakistani customer name matching (`findMatchingCustomer`, `normalizeCustomerId`) and phone normalization (`0300-1112233` → `923001112233`)
  - WhatsApp polite Roman Urdu reminder URI builder (`buildWhatsAppUrl`)
- [x] Implement `src/services/storageService.ts` (`localStorage` persistence, first-launch Pakistani kiryana demo seed data: Tariq Bhai, Ustad Aslam, Bilal Tailor, Haji Rasheed; optional personal API key & proxy mode preference)
- [x] Implement `src/hooks/useLedger.ts` (KPI totals, search & filter `All` / `Udhaar Due` / `Settled`, pure `applyDraftsToLedger` accounting helper, commit confirmed Review Card entries, quick cash vasooli, customer phone update, demo reset)
- [x] Implement `src/services/audioService.ts` (native Web Audio `MediaRecorder` + `AnalyserNode` live volume sampling) and `src/services/imageService.ts` (HTML5 Canvas resize/compression for paper register scans)
- [x] Implement `src/services/geminiService.ts` (Gemini 2.5 Flash multimodal client: default `POST /api/gemini` proxy, Settings key override & `VITE_GEMINI_API_KEY` dev fallback, strict JSON extraction schema & defensive parser)

---

## Phase 3: Premium Responsive UI ("Modern Bahi-Khata") — COMPLETE

- [x] Finalize design tokens in `src/index.css` (`#0F5132`, `#E8F5EE`, `#F7F8F5`, `#FFFFFF`, `#E5E7EB`, `#B91C1C`/`#FEF2F2`, `#15803D`/`#F0FDF4`, `#B45309`/`#FFFBEB`, `#111827`, `#6B7280`, `Plus Jakarta Sans` tabular-nums + `Inter`, safe-area padding)
- [x] Build custom inline SVG `BrandLogo` (geometric emerald Bahi-Khata ledger mark + acoustic voice bars — zero generic sparkle icons)
- [x] Build `KpiSummaryCards` (Total Udhaar Receivable, Today's Cash Collected, Due/Settled counts — compact mobile strip + structured desktop rail cards)
- [x] Build `CaptureActionHub`:
  - Desktop (`>= 840px`) left-rail capture studio: Voice `"Bol Kar Likhein"` with 7-bar grounded `AnalyserNode` acoustic meter, Scan Paper Register file/camera trigger, Type Urdu input & 1-tap sample phrases
  - Mobile (`< 840px`) sticky thumb-zone Bottom Action Dock (`env(safe-area-inset-bottom)`) with raised `"Bol Kar Likhein"` Mic CTA + Scan + Type Urdu
- [x] Build `ReviewEntryModal` (Human-in-the-Loop safety gate):
  - Displays `detected_transcript` and `confidence_note`
  - Editable fields for `customer_name` (with live `findMatchingCustomer` matched vs new customer amber badge), `items_summary`, `total_purchase_pkr`, `cash_paid_pkr`, live recalculated `net_udhaar_change` & `Current -> Projected` tabular balance
  - Supports multi-entry paper register scans (remove/edit individual rows) and explicit **Confirm & Save** / **Discard** actions
- [x] Build searchable/filterable `CustomerListRow` & `CustomerDetailDrawer` (bottom sheet `< 840px`, right slide-over drawer `>= 840px` with full history, quick cash vasooli, inline phone edit, and one-tap WhatsApp Urdu reminder)
- [x] Build `SettingsModal` (Proxy vs Personal API Key toggle/input in `localStorage`, connection status indicator, 2-step Reset Demo Data)
- [x] Assemble responsive `< 840px` / `>= 840px` (`max-width: 1200px`, `400px` left rail + expanded right ledger) in `src/App.tsx`

---

## Phase 4: Multi-Layer Testing & E2E Verification — COMPLETE

- [x] `npm run typecheck` passes with **0 TypeScript errors**
- [x] `npm test` (Vitest + RTL across `domain.test.ts` (20), `geminiService.test.ts` (13), `components.test.tsx` (6), and `app.test.tsx` (5 E2E `<App />` flows)): **44/44 Vitest tests passing** across 4 test files
- [x] `node --test functions/api/gemini.test.mjs` passes: **8/8 Cloudflare Pages proxy tests passing**
- [x] `npm run build` succeeds cleanly (`dist/_redirects` verified present; `dist/index.html`, CSS, JS bundle built with 0 errors)
- [x] E2E `<App />` flows verified via React Testing Library (`app.test.tsx`: seeded KPIs, filters/search, Detail Drawer + WhatsApp link + Quick Cash Receive, Demo Chip → mocked `/api/gemini` → Review Card human-in-the-loop edit/save, Settings Demo Reset) — *Note: Chrome remote debugging was unavailable on host; live URL visual/interactive verification will run in Phase 5*

---

## Phase 5: Cloudflare Pages Deployment & Live Smoke Test — COMPLETE

- [x] Deploy `dist/` + `functions/` to Cloudflare Pages (`https://roznaam.pages.dev`, preview `https://49f38a7c.roznaam.pages.dev`)
- [x] Set `GEMINI_API_KEY` encrypted secret in Cloudflare Pages project settings
- [x] Push clean repository to GitHub (`https://github.com/mhabibullah-dev/RozNaam`)
- [x] Run live smoke test on `https://roznaam.pages.dev`:
  - Verified `GET /` HTTP 200 and SPA fallback routing (`GET /ledger/demo` HTTP 200 via `_redirects`)
  - Verified live `POST /api/gemini` HTTP 200 via server-side `GEMINI_API_KEY` secret with Gemini 2.5 Flash structured JSON output and zero API key leaked in client bundle
