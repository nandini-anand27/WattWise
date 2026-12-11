# ⚡ WattWise — your bill, decoded

**Your bill tells you what you owe, not why, and not what to do about it. WattWise does.**

WattWise turns a photo of a real electricity bill into specific, personalized actions — each
priced in rupees and kg of CO₂ saved per month. A vision model *reads* the bill; every rupee and
CO₂ figure afterwards is computed deterministically by a slab-aware engine from your real billed
units. No faked numbers, ever.

- Upload a bill photo (JPG/PNG/WebP) → Groq vision extracts units, charges and the slab-rate table.
- Review and edit the extraction (OCR is never perfect) before analysis.
- Dashboard: headline savings with count-up, slab bar with "you are here" marker, top action cards
  with Apply toggles, appliance donut reconciled to billed kWh, CO₂ equivalents.
- Slab engine: marginal cost of your last unit, units until the next slab, extra ₹/unit on crossing.
- History: multi-month trend of units/₹/CO₂, seasonal peaks, biggest jump + likely reason,
  next-month prediction; batch upload; clearly-labelled sample data.
- What-if simulator: AC temperature, geyser minutes, hours/quantity sliders recompute the next bill
  and CO₂ live through the slab engine.
- Appliances screen: place-type presets (Home / Hostel / Campus), searchable 20+ item checklist,
  quantity/hours/wattage overrides, custom appliances — persisted and reused everywhere.

## Stack

| Layer     | Tech                                                              |
|-----------|-------------------------------------------------------------------|
| Backend   | Python 3.13, FastAPI, SQLite (stdlib sqlite3), Requests → Groq API |
| Vision    | Groq chat completions with a Llama 4 vision model, strict JSON    |
| Frontend  | React 18 + Vite 5, Tailwind CSS 3, Recharts, CSS/Framer-style motion |
| Storage   | `backend/data/wattwise.db` (auto-created & seeded on startup)     |

## Setup

```powershell
# 1) Backend (terminal 1)
cd backend
python -m venv venv
venv\Scripts\pip install -r requirements.txt
$env:GROQ_API_KEY = "gsk_..."        # free key: https://console.groq.com/keys
# optional overrides:
#   $env:GROQ_VISION_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct"
#   $env:WATTWISE_CO2_FACTOR = "0.82"
venv\Scripts\python -m uvicorn main:app --reload --port 8000

# 2) Frontend (terminal 2)
cd frontend
npm install
npm run dev                          # http://localhost:5173
```

Everything runs locally; the Vite dev server proxies `/api` and `/uploads` to `localhost:8000`.
Without `GROQ_API_KEY` the upload flow degrades gracefully to the manual-entry form, so the
demo never dead-ends.

### Tests

```powershell
cd backend
venv\Scripts\python -m unittest discover -s tests -v   # slab + savings engines, 3 example bills
```

## 2-minute demo script

1. **Upload** (30s) — Land on the hero: *"Your bill tells you what you owe, not why…"*.
   Drop `sample_bills/sample_bill_june.png` (or a real bill photo). Point out the scan-line
   animation over the image while the vision model reads it.
2. **Review** (20s) — Show the editable extraction: units, charges, and the slab-rate table read
   from the bill. Edit one value to prove nothing is hardcoded. Confirm → dashboard.
3. **Dashboard** (35s) — Headline count-up: *"You can save ₹X and Y kg CO₂ every month."*
   Walk the slab bar: where the user's units sit, marginal rate, units to the next slab, extra ₹/unit
   after crossing. Toggle an action card and watch the headline recompute live. Show the appliance
   donut ("estimates scaled to match your bill") and CO₂ equivalents (trees, km).
4. **Simulator** (15s) — Drag the AC-temperature slider from ~18°C to 26°C; the next bill and CO₂
   update instantly with an animated before/after panel.
5. **History** (20s) — Click *Load sample data* (labelled as sample) for a 12-month trend with a
   summer peak, biggest-jump insight, and the next-month prediction. End on the Appliances
   checklist for a Hostel/Campus preset to show breadth.

## Project layout

```
backend/
  main.py                 FastAPI app, CORS, static uploads, startup seeding
  db.py                   schema, indexes, connection helper
  routers/                bills, tariffs, appliances, misc (simulate/insights/sample-data)
  services/
    groq_service.py       vision extraction, strict JSON + one retry, raw-response logging
    slab_engine.py        tariff allocation, marginal rate, slab-aware savings (pure functions)
    savings_engine.py     appliance kWh, scaled breakdown, ranked actions, CO₂ equivalents
    tariffs.py            tariff lookup/upsert from bill-printed slabs
    seed.py               appliance library, saving actions, default tariff, sample bills
  tests/test_engines.py   unit tests (3 example bills) — run without any server
  scripts/make_sample_bills.py   regenerates synthetic demo bill PNGs
frontend/
  src/pages/              Upload, Dashboard, History, Simulator, Appliances, Settings
  src/components/ui.jsx    CountUp, Stat, Skeleton, EmptyState, Banner, Section
  src/api.js              typed fetch client + rupee/kWh/kg formatters
sample_bills/             synthetic demo bills + testing notes (see its README)
```

## API surface

`POST /api/bills/upload` (image → Groq draft JSON) · `POST /api/bills` (save confirmed bill;
bill-printed slabs upsert the utility tariff) · `GET /api/bills` · `GET /api/bills/{id}/analysis`
· `POST /api/bills/{id}/apply` · `DELETE /api/bills/{id}` · `POST /api/simulate` ·
`GET/PUT /api/tariffs` · `GET/POST /api/appliances` · `POST /api/sample-data` · `GET /api/insights`

Errors are structured (`{code, message}`) with friendly UI handling: bad image (400), missing key
(503, falls back to manual entry), Groq rate limit (429), malformed JSON (one retry, then manual).

## Assumptions & known limitations

- **Emission factor** 0.82 kg CO₂/kWh as the India grid average (configurable:
  `WATTWISE_CO2_FACTOR`); trees ≈ 21 kg CO₂/year, petrol car ≈ 0.171 kg CO₂/km.
- **Savings fractions** (e.g. AC 24°C ≈ 18%, LED swap ≈ 55%) are conservative rule-of-thumb
  constants from BEE-style guidance; the rupee impact is always slab-computed from real units.
- **Default tariff** is a representative domestic progressive slab table; the real utility table
  for a user is built automatically from slab rates printed on their bill (and editable in Settings).
- **Single demo user**: no auth; consumer names are extracted only to validate the read and are not
  attached to analyses.
- **P2 items not included**: PDF export, shareable summary card, hostel leaderboard/aggregation.
- Vision extraction depends on photo quality and Groq availability; the manual-entry fallback keeps
  every downstream feature usable without it.
