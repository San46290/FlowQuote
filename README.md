# FlowQuote

**Voice-first GST quotation studio for Indian B2B shop counters, dealers, and field teams.**

Turn messy, natural counter speech into accurate, branded GST quotation PDFs in seconds—without touching Word, Excel, or a calculator.

---

## The Problem

Creating formal GST quotations for B2B buyers typically takes **15 to 30 minutes of desk work** per inquiry. During peak market hours, shop owners and counter staff field **10 to 30 rate requests a day** across phone calls, WhatsApp, and walk-in counters.

- **Slow manual lookup:** Staff flip through paper pads or Excel sheets to look up item prices and HSN codes across 500 to 5,000+ SKUs, then compute discounts and GST on a calculator.
- **Lost deals:** By the time a formal quotation arrives, price-sensitive buyers have often ordered from a faster competitor.
- **Onboarding bottleneck & burnout:** New employees cannot memorize every product price, slowing down peak sales hours and adding pressure on owners and counter staff.

---

## Who Benefits

FlowQuote directly serves **owners, counter staff, sales representatives, and field technicians** running small B2B trading and technical service businesses across India—including dealers, wholesalers, and contractors in:

- Electricals & cables
- Pumps & motors
- Solar installations
- Hardware, plumbing & spare parts
- CCTV & security systems

India crossed **10 crore MSME registrations** across the Udyam Registration portal and Udyam Assist platform in late 2026. FlowQuote targets **50 lakh to 1 crore GST-registered B2B dealers, wholesalers, and contractors** who spend hours drafting customer quotations.

---

## Why Voice Comes First

- **Zero training required:** Millions of Indian shop owners still rely on paper pads because billing tools require training, menu navigation, and memorizing shortcuts. Speaking requires zero teaching—anyone who can explain a price to a customer can generate a GST PDF on day one.
- **No dropdown hunting:** Electrical, hardware, and spare-part dealers stock 500 to 5,000+ items. Searching dropdowns or typing exact model codes in Excel is painfully slow; speaking drastically cuts drafting time.
- **Built for Indian B2B counters:** Works with natural, fast-paced counter speech, live self-corrections (*"add 5 pumps, no wait make it 2"*), and mixed-language phrasing (**Tanglish, Kanglish, Hinglish**).

---

## How It Works

Initialize FlowQuote once by uploading your store's product catalog CSV (`sku, name, aliases, hsn, unit, rate, gst_rate`) and selecting your quotation PDF template. After that, every inquiry follows a fast voice loop:

1. **Dictate naturally** — Hold `Space` (push-to-talk) or tap the mic:
   > *"Quotation for Sharma Traders: 2 units of 3 HP pump set at 5% discount and 80 m cable. Include the GST too."*
2. **Filter noise & live corrections** — Strips background chatter, filler words, hesitations, and mid-sentence revisions (handled locally with zero keys, or enhanced with optional Gemini conversational command extraction when `GEMINI_API_KEY` is set).
3. **Deterministic catalog & GST math** — Matches catalog SKUs, retrieves exact rates and HSN codes, and calculates bulk discounts, **CGST + SGST**, **IGST** (auto-routed by buyer state or 15-character GSTIN), or **Without GST**, plus round-off and grand total.
4. **Live voice edits & readback** — Say commands like *"cut 4.2 m from cable"*, *"change state to Karnataka"*, *"remove that one"*, or *"review it"* to hear the updated quotation read back.
5. **Export & share** — Say *"confirm"* to generate a branded A4 PDF quotation on company letterhead with one-click **Download**, **Print**, and **WhatsApp Share**, automatically logged in local quotation history.

---

## What Changes & Success Metrics

| Metric | Before FlowQuote | FlowQuote Target |
| :--- | :--- | :--- |
| **Median time to quote** | 15–30 minutes | **Under 15–45 seconds** |
| **Zero-edit export rate** | Manual typing in Word/Excel | **≥ 85%** of dictated quotations exported with zero manual line-item edits |
| **Inquiry response speed** | Delayed until desk free time | **80%** of inquiries receive a formal PDF within **45 seconds** |
| **Conversion impact** | Deals lost to faster competitors | **15%–25% lift** in quote-to-order conversion |

---

## Main Risk & Mitigation

**Risk:** Outdated catalogs colliding with hyperlocal trade slang. Counter staff often use informal shorthand that does not match official SKU names—if matching silently picks the wrong variant or an outdated rate, the business could send an underpriced quote and lose margin.

**Mitigation:**
- **5-Second Visual Review Banner:** Low-confidence matches are flagged visually and read aloud for confirmation (*"Did you mean option 1 or 2?"*) before PDF export.
- **Deterministic Pricing & Tax Calculation:** AI never invents prices, HSN codes, or GST totals—every calculation comes strictly from the uploaded store catalog.
- **Self-Learning Slang Aliases:** When staff confirm a colloquial phrase against a catalog product, FlowQuote saves the alias locally (`data/learned_aliases.json`) so future dictations match automatically.

---

## Key Features

- **Zero-Key Startup:** Boots directly into Quote Studio with full catalog matching, GST math, 5 PDF templates, and history tracking—**no API keys required**.
- **Optional Gemini Conversational Command Extractor:** When `GEMINI_API_KEY` is provided in `.env`, Gemini reads long, messy counter sentences, removes fillers/curses/thank-yous, resolves self-corrections, and sends clean structured commands to the deterministic engine (with live trace pills in Voice Activity).
- **5 Branded A4 PDF Templates:** Classic Navy, Modern Emerald, Minimal Monochrome, Industrial Amber, and Corporate Crimson.
- **Indian State & Buyer GSTIN Routing:** Switches automatically between intra-state (`CGST + SGST`) and inter-state (`IGST`) from spoken state names or buyer GSTIN prefixes.
- **Custom CSV Catalog Upload & Local History:** Upload your store catalog anytime and track issued quotes, validity countdowns, and PDFs in `data/history.json`.

---

## Quick Start

### Option 1: Docker Compose (Recommended — Zero Keys Required)

```bash
docker compose up --build
```

- **Local HTTP:** `http://localhost:3000`
- **LAN / Mobile HTTPS (required for mic permissions):** `https://<your-ip>:3443`
- **Optional local Whisper STT service:** `docker compose --profile whisper up --build`

### Option 2: Run Locally with Node.js

```bash
npm install
npm test
npm start
```

Open `http://localhost:3000` in Chrome (recommended for Web Speech API microphone capture).

---

## Optional Environment Variables

FlowQuote starts cleanly without a `.env` file. To enable Gemini conversational command extraction, copy `.env.example` to `.env` locally (never commit `.env`):

```env
PORT=3000
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
OPENAI_API_KEY=
WHISPER_URL=http://whisper:9000
```

---

## Tech Stack

- **Backend:** Node.js, Express, PDFKit, Fuse.js, `csv-parse`, Multer
- **Voice & AI:** Browser Web Speech API (`en-IN`), Web Speech Synthesis, optional Faster-Whisper (Python/FastAPI), optional Google Gemini API (structured JSON command extraction)
- **Deployment:** Docker, Docker Compose, Caddy (automatic local HTTPS for LAN mic access)

---

## Project Structure

```text
flowquote/
├── data/                 # Sample seller profile & product catalog CSV
├── public/               # Quote Studio UI (HTML, CSS, voice capture & PDF actions)
├── server/
│   ├── index.js          # Express server, session management & API routes
│   ├── env.js            # Zero-dependency optional local .env loader
│   ├── gemini.js         # Optional Gemini conversational command extractor
│   ├── parser.js         # Filler filtering, self-correction & GSTIN/customer parsing
│   ├── matcher.js        # Catalog SKU matching + learned slang aliases
│   ├── commands.js       # Deterministic add/cut/remove/rename/state/tax commands
│   ├── gst.js            # Exact CGST, SGST, IGST & round-off calculations
│   ├── pdf.js            # 5 branded A4 PDFKit quotation templates
│   ├── states.js         # Indian state codes & place-of-supply detection
│   └── stt.js            # Optional Faster-Whisper speech-to-text bridge
├── test/                 # Unit tests (GST, parser, commands)
├── whisper/              # Optional self-hosted Faster-Whisper STT service
├── docker-compose.yml
└── .env.example
```
