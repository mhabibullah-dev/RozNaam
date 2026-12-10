# AGENTS.md — RozNaam Engineering & Design Constitution

This document is the binding engineering, architecture, security, and visual design constitution for **RozNaam** — an AI Voice & Paper Register Udhaar Ledger built for Pakistani retail/kiryana merchants.

---

## 1. Tech Stack & Architectural Rules

- **Frontend Core**: **React 19** + **TypeScript (strict mode)** + **Vite 6**
- **Styling & Icons**: **Tailwind CSS v4** (`@tailwindcss/vite`) + **`lucide-react`**
- **Native Browser Capabilities**:
  - **Voice Capture**: Web Audio `MediaRecorder` API + `AnalyserNode` (for subtle, grounded live recording levels — zero sci-fi orbs)
  - **Paper Khata Photo Scan**: `<input type="file" accept="image/*" capture="environment">` + HTML5 **Canvas image resize/compression** before base64 upload
  - **Persistence**: Browser `localStorage` (versioned keys for customers, transactions, and optional user API settings)
  - **WhatsApp Reminders**: Standard `https://wa.me/{phone}?text=...` deep links with polite Roman Urdu / Urdu messages
- **Serverless Proxy & Hosting**: **Cloudflare Pages** (`dist/` static bundle + `public/_redirects` SPA fallback + `functions/api/gemini.js` Pages Function)
- **Testing Stack**: **Vitest** + `jsdom` + **React Testing Library** (`@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`) + Node built-in `node:test` for `functions/api/gemini.test.mjs`

### Strict Engineering Rules

1. **TypeScript Strict Mode (`no any` in Business Logic)**.
   - `tsconfig.json` enforces `"strict": true`.
   - Never use `any` in domain models, accounting math, services, hooks, or components. Use explicit interfaces, discriminated unions, and `unknown` narrowed with defensive type guards for external LLM/storage JSON.
2. **Zero Unnecessary Backend Bloat**.
   - Keep the entire server-side surface to the single stateless Cloudflare Pages Function (`functions/api/gemini.js`).
   - Do not introduce ORMs, Express servers, auth providers, or external databases; merchant ledger state lives fast and offline-ready in `localStorage`.
3. **PWA Mobile-First Ergonomics**.
   - `index.html` must include `width=device-width, initial-scale=1.0, viewport-fit=cover` and `<meta name="theme-color" content="#0F5132" />`.
   - `public/manifest.json` configures standalone PWA metadata (`RozNaam`, `#0F5132`, `#F7F8F5`).
   - `public/_redirects` contains `/* /index.html 200` so Cloudflare Pages serves SPA routes cleanly.
   - Sticky mobile bottom controls MUST account for `env(safe-area-inset-bottom)` so thumb-zone buttons never collide with iOS/Android gesture bars.
4. **Windows / Sandbox Execution Notes**.
   - On Windows, `npm install` and `wrangler` deployment commands require network access. Always attempt sandboxed execution first; elevate only when blocked by network or transient Windows `EPERM`.

---

## 2. Gemini 2.5 Flash Contract & Security

### Model & Endpoint Routing

- **Model**: `gemini-2.5-flash` (multimodal: voice audio, resized paper register photos, and Urdu / Punjabi / Roman Urdu / English text).
- **Zero-Key-Leakage Production Architecture**:
  - **Default Production Path**: The frontend sends `POST /api/gemini` to the same-origin Cloudflare Pages Function at `functions/api/gemini.js`.
  - `functions/api/gemini.js` reads `context.env.GEMINI_API_KEY` server-side and forwards `{ contents, system_instruction, generationConfig }` to Google's Gemini REST API. **No production Gemini API key is ever bundled into or exposed in client JavaScript.**
  - Error responses from `/api/gemini` must scrub any accidental API key echo.
- **Routing & Local/Demo Fallback Precedence**:
  1. **User Override Key (Settings Modal)**: If the merchant enters a personal Gemini API key in Settings (persisted in `localStorage`) and selects direct mode (or disables proxy), the client calls the Gemini REST API directly using that key.
  2. **Production Proxy (Default)**: Otherwise, when proxy mode is enabled (default), the client sends `POST /api/gemini`.
  3. **Local Dev Fallback**: If proxy mode is off and no Settings key is stored, fall back to `import.meta.env.VITE_GEMINI_API_KEY` for local `vite` development without `wrangler pages dev`.

### Strict JSON Extraction Schema

All Gemini calls must request `responseMimeType: "application/json"` with the existing customer roster supplied as context so Gemini matches customer spellings accurately:

```json
{
  "detected_transcript": "string — transcribed voice note, paper register OCR summary, or normalized Urdu/Roman Urdu input",
  "confidence_note": "string — concise merchant-friendly note on clarity or any ambiguity to double-check",
  "transactions": [
    {
      "customer_name": "string — customer name (prefer exact match from existing ledger roster)",
      "matched_existing_customer": true,
      "items_summary": "string — concise summary of goods or payment (e.g. '2kg Atta, 1L Oil' or 'Cash vasooli')",
      "total_purchase_pkr": 1890,
      "cash_paid_pkr": 500,
      "net_udhaar_change": 1390,
      "transaction_type": "UDHAAR_ADDED | PAYMENT_RECEIVED | MIXED",
      "polite_urdu_reminder": "string — respectful Roman Urdu / Urdu WhatsApp reminder message"
    }
  ]
}
```

#### Accounting Invariants (Enforced in Parser & UI)
- `total_purchase_pkr`: Non-negative number (`>= 0`) in PKR representing goods/services purchased.
- `cash_paid_pkr`: Non-negative number (`>= 0`) in PKR representing cash paid immediately.
- `net_udhaar_change`: Always derived/validated as `total_purchase_pkr - cash_paid_pkr`:
  - **Positive (`> 0`)**: Udhaar added (customer owes more).
  - **Negative (`< 0`)**: Cash vasooli / payment received (reduces outstanding udhaar).
  - **Zero (`0`)**: Full cash sale (no udhaar delta).
- `transaction_type` (normalize case-insensitively on parse):
  - `UDHAAR_ADDED` when `total_purchase_pkr > 0` and `cash_paid_pkr === 0`.
  - `PAYMENT_RECEIVED` when `total_purchase_pkr === 0` and `cash_paid_pkr > 0`.
  - `MIXED` when both `total_purchase_pkr > 0` and `cash_paid_pkr > 0`.

### Human-in-the-Loop Financial Safety (Non-Negotiable)

- **AI NEVER mutates balances directly.**
- Every AI extraction — from voice audio, paper khata photo scan, or typed Urdu text — **MUST** open the editable **Review Card** modal/sheet.
- On the Review Card, the merchant inspects `detected_transcript` and `confidence_note`, edits any field (`customer_name`, `items_summary`, `total_purchase_pkr`, `cash_paid_pkr`, with live recalculated `net_udhaar_change`), removes unwanted rows on multi-line paper scans, and explicitly clicks **Confirm & Save** before ledger state or `localStorage` is updated.

---

## 3. Anti-AI-Slop Premium UI Constitution ("Modern Bahi-Khata")

RozNaam must feel like a **grounded, calm, high-trust Pakistani merchant fintech product** — combining the legibility of a clean paper bahi-khata ledger with crisp modern financial software precision.

### Explicit Design Bans (Zero Tolerance)
- **NO** dark neon gradients or glassmorphism soup.
- **NO** glowing AI orbs, pulsing sci-fi rings, or futuristic cyberpunk animations.
- **NO** purple/cyan/magenta "AI slop" palettes.
- **NO** chatbot bubble interfaces (`ChatGPT`-style message threads).
- **NO** generic AI sparkle icons (e.g., `Sparkles`, `Wand2`, magic stars). Use grounded icons (`Mic`, `Camera`, `ScanLine`, `BookOpen`, `FileText`, `Check`, `MessageCircle`, `Search`, `Settings`).

### Exact Color Palette

| Token | Hex | Usage |
|---|---|---|
| **Primary Emerald** | `#0F5132` | Primary CTAs, brand mark, active tabs, focus rings |
| **Sage Tint** | `#E8F5EE` | Soft active pills, selected rows, subtle brand highlights |
| **Warm Paper Surface** | `#F7F8F5` | App canvas background (paper khata warmth, never harsh `#FFFFFF` canvas) |
| **Card Surface** | `#FFFFFF` | Ledger cards, KPI tiles, modals, side drawer |
| **Card Border** | `#E5E7EB` | Crisp `1px solid #E5E7EB` hairline borders (prefer hairline borders over heavy shadows) |
| **Udhaar Crimson** | `#B91C1C` | Outstanding udhaar balances, debit amounts |
| **Udhaar Tint** | `#FEF2F2` | Soft crimson pill/surface tint for unpaid udhaar |
| **Cash Green** | `#15803D` | Cash collected / vasooli / settled state |
| **Cash Tint** | `#F0FDF4` | Soft green pill/surface tint for cash & settled badges |
| **New / Attention Amber** | `#B45309` | New customer badge, confidence caution, partial-payment cues |
| **Attention Tint** | `#FFFBEB` | Soft amber tint for review notices & new customer chips |
| **Primary Ink** | `#111827` | Headings, customer names, primary figures |
| **Secondary Ink** | `#6B7280` | Subtitles, timestamps, helper copy, metadata |

### Typography & Currency Standards
- **Monetary Figures & Headings**: `Plus Jakarta Sans` (`600` / `700` / `800`).
  - **Every PKR figure MUST apply `font-variant-numeric: tabular-nums` (`tabular-nums`)** so columns and counters align cleanly without horizontal jitter.
- **Body, Labels & Controls**: `Inter` (`400` / `500` / `600`).
- **PKR Currency Formatting**: Always format via `Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })` prefixed with `Rs. ` (e.g., `Rs. 1,890`, `+Rs. 390`, `-Rs. 1,000`, `Rs. 0`). Never use `$` or unformatted raw numbers in UI rows.

### Responsive Breakpoints & Layout Architecture

Single responsive threshold at **`840px`** (custom Tailwind breakpoint or CSS media query at `840px`):

- **Mobile Layout (`< 840px`)**:
  - Clean compact top bar + compact KPI summary strip.
  - Search input + filter pills (`All`, `Udhaar Due`, `Settled`) + scrollable customer ledger list (with extra bottom padding so rows clear the sticky dock).
  - **Sticky Thumb-Zone Bottom Action Dock** padded with `env(safe-area-inset-bottom)`:
    - Prominent raised center/primary Mic CTA: **"Bol Kar Likhein"** (`#0F5132`).
    - Flanking secondary actions: **Scan** (paper register photo) and **Type Urdu** (typed Urdu/Roman Urdu AI parse).
  - Review Card, Customer Details, and Settings open as **full/tall bottom sheets** with clean drag-handle/header ergonomics.
- **Desktop Layout (`>= 840px`)**:
  - Centered **`max-width: 1200px`** container on Warm Paper `#F7F8F5`.
  - **2-Column Merchant Studio**:
    - **Left Rail (`400px` fixed width)**: KPI summary cards + dedicated Capture Action Hub (Voice `"Bol Kar Likhein"` with grounded `AnalyserNode` audio meter while recording, Scan Paper Register, Type Urdu note).
    - **Right Column (`flex-1`, min-width `0`)**: Searchable, filterable customer ledger table/list with crisp tabular balances and one-tap WhatsApp reminder buttons.
  - Customer details open in a **right-hand slide-over detail drawer** with transaction history, quick cash vasooli form, phone editor, and polite Urdu WhatsApp reminder launch.

---

## 4. Directory Structure

```text
functions/
  api/
    gemini.js                  # Cloudflare Pages Function proxy (reads context.env.GEMINI_API_KEY)
    gemini.test.mjs            # Node built-in test suite for proxy contract & error scrubbing
public/
  manifest.json                # RozNaam PWA manifest (#0F5132 / #F7F8F5)
  _redirects                   # Cloudflare Pages SPA fallback: /* /index.html 200
src/
  index.css                    # Tailwind v4 @import + @theme Modern Bahi-Khata tokens & safe-area utils
  main.tsx                     # React 19 entrypoint
  App.tsx                      # Responsive <840px / >=840px Merchant Studio assembly
  types/                       # Strict TypeScript domain models & AI schema types
  services/                    # storageService, audioService, imageService, geminiService
  hooks/                       # useLedger state hook (KPIs, matching, filters, WhatsApp URI)
  utils/                       # formatPkr, relativeDate, normalizePhone, name matching
  components/                  # BrandLogo SVG, KpiSummaryCards, CaptureActionHub, ReviewEntryModal,
                               # CustomerListRow, CustomerDetailDrawer, SettingsModal
  test/                        # Vitest setup + unit & component tests
index.html                     # Plus Jakarta Sans + Inter, viewport-fit=cover, #0F5132 theme-color
vite.config.ts                 # Vite 6 + React + Tailwind v4 + Vitest jsdom config
tsconfig.json                  # TypeScript strict configuration
```

---

## 5. Testing & Verification Gates (Definition of Done)

Every release candidate MUST pass all five gates cleanly:

1. **Strict TypeScript Check**:
   ```powershell
   npm run typecheck
   ```
   Must exit `0` with **0 errors**.
2. **Unit & Component Tests (Vitest + RTL)**:
   ```powershell
   npm test
   ```
   Must pass all domain/accounting/parser unit tests and UI component tests (including Review Card edit-before-save human-in-the-loop safety).
3. **Cloudflare Pages Function Proxy Tests**:
   ```powershell
   node --test functions/api/gemini.test.mjs
   ```
   Must pass all CORS, validation, missing-secret, payload-forwarding, upstream error scrubbing, and network failure tests.
4. **Production Release Build**:
   ```powershell
   npm run build
   ```
   Must succeed with 0 errors and produce `dist/_redirects`.
5. **Live Chrome Desktop & Mobile Visual Audit**:
   Verify the built production app in Chrome at **Desktop (`1440px`)** and **Mobile (`390px`)** viewports — confirming Modern Bahi-Khata palette & typography, tabular PKR alignment, zero horizontal overflow, safe-area thumb dock, working Capture → Review Card → Ledger Save flow, and zero console errors.
