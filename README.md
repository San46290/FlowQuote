Replace the contents of `D:\Projects\flowquote\README.md` with the markdown below—it combines your pitch, target market, voice-first rationale, success metrics, and risk mitigation with accurate setup instructions for FlowQuote v20.

````markdown
# FlowQuote

**Voice-first GST quotation studio for Indian B2B shop counters, dealers, and field teams.**

Turn messy, natural counter speech into accurate, branded GST quotation PDFs in seconds—without touching Word, Excel, or a calculator.

---

## The Problem

Creating formal GST quotations for B2B buyers typically takes **15 to 30 minutes of desk work** per inquiry. During peak market hours, shop owners and counter staff field **10 to 30 rate requests a day** across phone calls, WhatsApp, and walk-in counters.

- **Slow manual lookup:** Staff flip through paper pads or Excel sheets to find item rates and HSN codes across 500 to 5,000+ SKUs, then compute discounts and GST on a calculator.
- **Lost deals:** By the time a formal PDF arrives, price-sensitive buyers have often ordered from a faster competitor.
- **Onboarding bottleneck & burnout:** New employees cannot memorize every SKU rate, slowing down peak hours and adding pressure on owners and counter staff.

---

## Who Benefits

FlowQuote is built for **owners, counter staff, sales representatives, and field technicians** running small B2B trading and technical service businesses across India—including dealers, wholesalers, and contractors in:

- Electricals & cables
- Pumps & motors
- Solar installations
- Hardware, plumbing & spare parts
- CCTV & security systems

India crossed **10 crore MSME registrations** across the Udyam Registration portal and Udyam Assist platform in late 2026. FlowQuote directly targets **50 lakh to 1 crore GST-registered B2B dealers, wholesalers, and contractors** who draft customer quotations every day.

---

## Why Voice Comes First

- **Zero training required:** Millions of shop owners still use paper pads because billing software demands menu navigation, shortcuts, and training. Anyone who can quote a price aloud to a customer can generate a GST PDF on day one.
- **No dropdown hunting:** Searching 500 to 5,000+ electrical or hardware SKUs by model code in Excel is painfully slow; speaking cuts drafting time dramatically.
- **Built for real Indian counters:** Handles natural, fast-paced counter speech, live self-corrections (*"add 5 pumps, no wait make it 2"*), and mixed-language phrasing (**Tanglish, Kanglish, Hinglish**).

---

## How It Works

Initialize FlowQuote once by uploading your store's product catalog CSV (`sku, name, aliases, hsn, unit, rate, gst_rate`) and selecting your quotation PDF template. After that, every inquiry follows a fast voice loop:

1. **Dictate naturally** — Hold `Space` (push-to-talk) or tap the mic:
   > *"Quotation for Sharma Traders: 2 units of 3 HP pump set at 5% discount and 80 m cable. Include the GST too."*
2. **Filter noise & live corrections** — Strips background chatter, filler words, hesitations, and mid-sentence revisions (via the built-in zero-key engine, or upgraded with optional Gemini conversational command extraction when `GEMINI_API_KEY` is set).
3. **Deterministic catalog & GST engine** — Matches catalog SKUs, fetches exact rates and HSN codes, and calculates line-item discounts, **CGST + SGST**, **IGST** (auto-routed by buyer state or 15-character GSTIN), or **Without GST**, plus round-off and grand total.
4. **Quick review & edit by voice** — Say commands like *"cut 4.2 m from cable"*, *"change state to Karnataka"*, *"remove that one"*, or *"review it"* for a live voice readback.
5. **Export & share** — Say *"confirm"* to generate a branded A4 PDF quotation with one-click **Download**, **Print**, and **WhatsApp Share**, automatically logged in local quotation history.

---

## What Changes & How We Measure Success

| Metric | Before FlowQuote | FlowQuote Target |
| :--- | :--- | :--- |
| **Median time to quote** | 15–30 minutes | **Under 15–45 seconds** |
| **Zero-edit export rate** | Manual typing in Word/Excel | **≥ 85%** of dictated quotes exported with zero manual line-item edits |
| **Inquiry response speed** | Delayed until desk free time | **80%** of inquiries receive a formal PDF within **45 seconds** |
| **Business impact** | Deals lost to faster competitors | **15%–25% lift** in quote-to-order conversion |

---

## Main Risk & Mitigation

**Risk:** Outdated product catalogs colliding with hyperlocal trade slang. Counter staff use informal shorthand that may not match official SKU names; if matching silently selects the wrong variant or an outdated rate, the business risks sending an underpriced quote and losing margin.

**How FlowQuote solves it:**
- **Visual Review Banner (5-second check):** Low-confidence product matches are flagged visually and read aloud for confirmation (*"Did you mean option 1 or 2?"*) before export.
- **Deterministic Pricing & Tax Math:** AI is never allowed to invent prices, HSN codes, or GST totals—every calculation comes strictly from the uploaded store catalog.
- **Self-Learning Slang Aliases:** When staff confirm a colloquial phrase against a catalog item, FlowQuote saves the mapping locally (`data/learned_aliases.json`) so future dictations match automatically.

---

## Key Features

- **Zero-Key Startup:** Boots and runs its full Quote Studio, catalog matcher, GST engine, 5 PDF templates, and history tracker with **no API keys required**.
- **Optional Gemini Conversational Extractor:** When `GEMINI_API_KEY` is provided in `.env`, Gemini reads long, messy counter sentences, strips fillers/curses/thank-yous, resolves self-corrections, and passes clean structured commands into the deterministic engine (with live trace pills in Voice Activity).
- **5 Branded PDF Templates:** Classic Navy, Modern Emerald, Minimal Monochrome, Industrial Amber, and Corporate Crimson.
- **Indian State & Buyer GSTIN Routing:** Automatically switches between intra-state (`CGST + SGST`) and inter-state (`IGST`) from spoken state names or buyer GSTIN prefixes.
- **Custom CSV Catalog Upload & Local History:** Upload your own store catalog anytime and track issued quotes, validity countdowns, and PDFs in `data/history.json`.

---

## Quick Start

### Option 1: Docker Compose (Recommended — Zero Keys Required)

```bash
docker compose up --build
