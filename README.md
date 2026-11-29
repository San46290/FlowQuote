# FlowQuote

**English voice-first GST quotation generator with 5 PDF templates, strict filler-word filtering, live clock, custom CSV catalog upload, and quotation history tracking.**

## Quick Start

```bash
docker compose up --build
```

- **HTTP (local):** http://localhost:3000
- **HTTPS (phone/LAN mic):** https://&lt;your-ip&gt;:3443

> **Local Node run:** `npm install && npm test && npm start`

## Key Features

- **5 PDF Quotation Templates:** Classic Navy, Modern Emerald, Minimal Monochrome, Industrial Amber, and Corporate Crimson (selectable in Settings or directly on the quotation sheet).
- **Strict Filler-Word Filtering:** Strips conversational fillers (*"Okay, do this"*, *"Wait a second"*, *"um"*, *"basically"*) so only real commands and catalog items are processed.
- **Live Date & Time:** Running clock in the header bar and Catalog drawer.
- **Local History Tracker:** Persists generated quotations (`data/history.json`) with customer name, issued timestamp, validity countdown, template, items, grand total, and PDF link — zero external database or API keys required.
