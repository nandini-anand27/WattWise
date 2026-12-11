"""Groq vision extraction: bill photo -> strict JSON draft.

The LLM is used ONLY to read the image. Every rupee/CO2 figure the app shows
later is computed deterministically by the slab/savings engines.

Model selection — automatic fallback chain (most capable → most available):
  1. GROQ_VISION_MODEL env var (explicit override, if set)
  2. meta-llama/llama-4-scout-17b-16e-instruct  (best quality, preview)
  3. meta-llama/llama-4-maverick-17b-128e-instruct (alternative Llama 4 vision)
  4. meta-llama/llama-3.2-90b-vision-preview     (older but stable)
  5. meta-llama/llama-3.2-11b-vision-preview     (smallest, most available)

If ALL models fail or return errors, the service raises ExtractionError with
code="vision_unavailable" and the UI falls back to the manual-entry form so
the demo never dead-ends even if Groq has an outage.

API key comes from GROQ_API_KEY and is never sent to the frontend.
Raw model responses are logged to backend/logs/groq_raw.log for debugging.
"""
import base64
import json
import os
import re
import time

import requests

from db import LOG_DIR

GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models"

# Ordered fallback chain: best vision quality first, most available last.
# Current Groq vision model (as of late 2026 per console.groq.com/docs/vision).
# qwen/qwen3.8-27b is the only production vision model on GroqCloud free tier.
# All llama-3.2 vision and llama-4 vision models have been deprecated/removed.
VISION_MODEL_CHAIN = [
    "qwen/qwen3.8-27b",
    "meta-models/muse-spark-open",   # 816B MoE, limited preview fallback
]

LOG_FILE = os.path.join(LOG_DIR, "groq_raw.log")

FIELDS = [
    "utility", "consumer_name", "billing_month", "period_start", "period_end",
    "units_kwh", "previous_reading", "current_reading", "amount_total",
    "energy_charges", "fixed_charges", "taxes", "sanctioned_load",
]

# ---------------------------------------------------------------------------
# Vision prompt — tuned for real Indian domestic electricity bills, with
# deep knowledge of BESCOM (Karnataka) LT1 bills which are the most common
# bill type seen in this application.
#
# Key BESCOM bill facts learned from real bill photos:
#
# STRUCTURE
#   • Bilingual — Kannada labels appear first, English translation follows on
#     the same line (e.g. "ಬಳಕೆ/Consumption(Units)").  Trust the English part.
#   • Account block: RR No / Acc Id / M.R Code, Name and Address, Tariff (LT1),
#     Sanc(tioned) Load (kW+HP), GJS Reg Date, Average (FY22-23), Entitlement Units
#   • Bill block: Bill Period (DD/MM/YYYY - DD/MM/YYYY), Rdng. Date, Bill No
#   • Consumption block: Pres. Rdg. (current), Prev. Rdg. (previous),
#     Constant (multiplier, almost always 1),
#     Consumption(Units) = the actual kWh figure we want  ← THIS is units_kwh
#     Recorded MD (kW), Power Factor
#     "Eligible for subsidy" / "Units chargeable"
#
# CHARGE STRUCTURE — BESCOM LT1 (flat-rate, NOT telescopic slabs)
#   Sub-Total-1  (actual charges before Gruha Jyothi subsidy):
#     Fixed Charges         (Sanctioned kW × rate, e.g. 1 KW × 150 = 150)
#     Energy Charges        (units × flat rate ≈ ₹5.8–5.9/unit)
#     FPPCA Charges         (small fuel-pass-through, can be negative)
#     P & G Surcharge (GOK Portion)  (≈ 0.35 ₹/unit)
#     Tax @ 9.0%
#   Sub-Total-2  (Gruha Jyothi Subsidy — Karnataka state scheme):
#     Identical line items to Sub-Total-1 but as a credit/subsidy
#   Bill Amount (1-2) = Sub-Total-1 − Sub-Total-2
#     • If the consumer's consumption ≤ Entitlement Units, the full bill
#       is covered by the subsidy → Bill Amount = ₹0.00
#     • If consumption > Entitlement Units, only the subsidised portion is
#       covered and there is a residual Bill Amount
#   Additional charges (may appear): PF Penalty, Ex.Load/MD Penalty, Interest
#   FY True-Up Charges (EC / TAX / GJ SUB / GJ TAX) — annual reconciliation
#   Arrears / Credits (ಬಾಕಿ/Arrears) — can be positive or negative
#   Net Payable (ಪಾವತಿಯ ಮೊತ್ತ/Net Payable) ← final amount the consumer pays
#   Due Date (ಪಾವತಿಗೆ ಕಡೆಯ ದಿನಾಂಕ/Due Date)
#
# WHAT TO EXTRACT AS amount_total
#   Use "Net Payable" (ಪಾವತಿಯ ಮೊತ್ತ / Net Payable) — the FINAL line.
#   This can be ₹0, negative (credit), or a small positive after subsidy and arrears.
#   Do NOT use Cur. Demand Payable or Sub-Total-1 as amount_total.
#
# WHAT TO EXTRACT AS energy_charges
#   Use the Energy Charges line from Sub-Total-1 (the first occurrence / actual
#   charge block, before the Gruha Jyothi subsidy repetition).
#
# WHAT TO EXTRACT AS fixed_charges
#   The Fixed Charges line from Sub-Total-1 (e.g. "3.0 KW  120.0  360.00").
#   Extract the final rupee amount (360.00), not the rate.
#
# WHAT TO EXTRACT AS taxes
#   The "Tax @ 9.0%" line amount from Sub-Total-1.
#   Also add FPPCA + P&G Surcharge amounts if no separate taxes field is present;
#   otherwise leave taxes as just the Tax @ 9% amount.
#
# WHAT TO EXTRACT AS units_kwh
#   "Consumption(Units)" or "ಬಳಕೆ/Consumption(Units)" — a small integer such as
#   19, 25, 31, 39, 43, 45, 57, 107, 154, 261, 290, 401 etc.
#   NOT the meter reading difference. NOT "Eligible for subsidy" units.
#   If a "Constant" multiplier > 1 appears, units_kwh = raw consumption × Constant.
#
# SLAB TABLE
#   BESCOM LT1 bills do NOT print a telescopic slab table like MSEDCL/TNEB.
#   Instead they list individual charge components (Fixed, Energy, FPPCA, P&G, Tax).
#   For BESCOM bills, return "slabs": [] unless you can clearly see a bracketed
#   slab-rate table (e.g. "0-100 units @ ₹X, 101-200 @ ₹Y ...").
#   The energy rate per unit can be inferred as: energy_charges / units_kwh.
#
# BILLING MONTH
#   Derive from Bill Period end date, e.g. "13/10/2026 - 13/11/2026" → "2026-11".
#   Convert DD/MM/YYYY dates to YYYY-MM-DD for period_start and period_end.
#
# NON-ELECTRICITY DOCUMENTS
#   If the image is NOT an electricity bill (e.g. a hospital invoice, restaurant
#   receipt, bank statement, or any other document), return:
#   {"not_electricity_bill": true, "utility": null, "units_kwh": null,
#    "amount_total": null, "energy_charges": null, "fixed_charges": null,
#    "taxes": null, "sanctioned_load": null, "previous_reading": null,
#    "current_reading": null, "consumer_name": null, "billing_month": null,
#    "period_start": null, "period_end": null, "slabs": []}
#   This is important — do not try to shoehorn a medical or other invoice into
#   electricity bill fields.
# ---------------------------------------------------------------------------

PROMPT = """You are an expert at reading Indian electricity bills, with specialist knowledge of
BESCOM (Bangalore Electricity Supply Company) Karnataka LT1 domestic bills, which are bilingual
in Kannada and English.

STEP 1 — Document check: If this is NOT an electricity bill (e.g. hospital invoice, receipt,
bank statement), return exactly:
{"not_electricity_bill": true, "utility": null, "consumer_name": null,
 "billing_month": null, "period_start": null, "period_end": null,
 "units_kwh": null, "previous_reading": null, "current_reading": null,
 "amount_total": null, "energy_charges": null, "fixed_charges": null,
 "taxes": null, "sanctioned_load": null, "slabs": []}

STEP 2 — For genuine electricity bills, return ONLY a single JSON object with NO markdown,
NO commentary, using exactly these keys (null if not found/unreadable):

  utility           Full utility name (e.g. "Bangalore Electricity Supply Company (BESCOM)")
  consumer_name     Name from "Name and Address" field
  billing_month     YYYY-MM derived from the Bill Period end date
  period_start      YYYY-MM-DD (convert from DD/MM/YYYY on the bill)
  period_end        YYYY-MM-DD (convert from DD/MM/YYYY on the bill)
  units_kwh         Number from "Consumption(Units)" or "ಬಳಕೆ/Consumption(Units)".
                    This is the ACTUAL kWh consumed — a small integer like 19, 25, 57, 107,
                    154, 261, 290, 401 etc. NOT the meter reading, NOT "Eligible for subsidy".
                    Multiply by Constant if Constant > 1.
  previous_reading  "Prev. Rdg." or "ಹಿಂದಿನ ಮಾಪನ" — the smaller meter reading
  current_reading   "Pres. Rdg." or "ಇಂದಿನ ಮಾಪನ" — the larger meter reading
  amount_total      "Net Payable" or "ಪಾವತಿಯ ಮೊತ್ತ" — the FINAL amount the consumer
                    pays. Can be 0, negative, or small after Gruha Jyothi subsidy and arrears.
                    Do NOT use "Cur. Demand Payable" or "Sub-Total-1" here.
  energy_charges    Energy Charges amount from Sub-Total-1 (the first/actual charge block,
                    before the Gruha Jyothi subsidy repeat). E.g. "401.0  5.8  2325.80" → 2325.80
  fixed_charges     Fixed Charges rupee amount from Sub-Total-1. E.g. "3.0 KW 150.0 460.00" → 460.00
  taxes             "Tax @ 9.0%" amount from Sub-Total-1. Plain number, no % symbol.
  sanctioned_load   "Sanc. Load" or "ಮಂಜೂರಿ ಪ್ರಮಾಣ" in kW (e.g. "3KW+0HP" → 3)
  slabs             Array of slab objects {from_units, to_units, rate} if a telescopic slab
                    table is explicitly printed. For BESCOM LT1 bills this is almost always [].

FIELD-LEVEL TIPS FOR BESCOM BILLS:
- Bill Period format: "DD/MM/YYYY - DD/MM/YYYY". billing_month = end-date year-month.
- Consumption(Units) is NOT the difference of meter readings directly — read the printed
  "Consumption(Units)" label specifically. It may differ if Constant ≠ 1.
- The bill prints Sub-Total-1 (actual charges) and then Sub-Total-2 (Gruha Jyothi subsidy,
  which mirrors Sub-Total-1). Bill Amount (1-2) is often ₹0. Net Payable includes arrears.
- FPPCA Charges and P & G Surcharge are separate lines; include them in taxes only if
  no "Tax @ 9%" line exists; otherwise use only the Tax @ 9% line for taxes.
- Negative Net Payable means the consumer has a credit balance — extract it as a negative number.
- FY True-Up Charges (EC / TAX / GJ SUB / GJ TAX) are reconciliation items; do not add
  them to energy_charges or amount_total; they are already reflected in Net Payable.

All numbers must be plain floats/integers — no ₹ symbols, commas, or unit suffixes."""

RETRY_SUFFIX = (
    " IMPORTANT: your previous reply was not valid JSON. "
    "Reply again with ONLY the raw JSON object starting with { and ending with }. "
    "No markdown fences, no commentary, no extra keys."
)


class ExtractionError(Exception):
    def __init__(self, message: str, code: str, status: int = 502):
        super().__init__(message)
        self.code = code
        self.status = status


def _log(tag: str, text: str):
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(f"\n===== {tag} {time.strftime('%Y-%m-%d %H:%M:%S')} =====\n{text}\n")
    except OSError:
        pass


def _strip_fences(text: str) -> str:
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    return text.strip()


def _to_number(v):
    if v is None:
        return None
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    cleaned = re.sub(r"[^\d.\-]", "", str(v))
    if cleaned in ("", "-", ".", "-."):
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _normalize(data: dict) -> dict:
    """Normalise raw model output to our canonical draft schema.

    Extra handling added for BESCOM / Karnataka bills:
    - If the model returns `not_electricity_bill: true`, we propagate that flag.
    - If no slab table is present but we have both energy_charges and units_kwh,
      we synthesise a single-rate virtual slab so the slab engine can function.
      This is correct for BESCOM LT1 (flat per-unit rate) and other flat-tariff
      utilities that don't print a telescopic slab table.
    - `amount_total` is kept even when negative (Gruha Jyothi credit balance).
    """
    out = {}

    # Propagate the non-electricity-document sentinel flag.
    out["not_electricity_bill"] = bool(data.get("not_electricity_bill"))

    for f in FIELDS:
        v = data.get(f)
        if f in ("units_kwh", "energy_charges", "fixed_charges", "taxes",
                  "sanctioned_load", "previous_reading", "current_reading"):
            out[f] = _to_number(v)
        elif f == "amount_total":
            # allow negatives (Gruha Jyothi credit balance)
            raw = _to_number(v)
            out[f] = raw  # None, 0, positive, or negative
        else:
            out[f] = (str(v).strip() if v not in (None, "") else None)

    # --- Slab normalisation ---
    slabs = []
    for s in data.get("slabs") or []:
        if not isinstance(s, dict):
            continue
        row = {
            "from_units": _to_number(s.get("from_units")),
            "to_units": _to_number(s.get("to_units")),
            "units_charged": _to_number(s.get("units_charged")),
            "rate": _to_number(s.get("rate")),
            "amount": _to_number(s.get("amount")),
        }
        if row["rate"] is not None and row["from_units"] is not None:
            slabs.append(row)
    slabs.sort(key=lambda r: r["from_units"] or 0)

    # --- Synthesise a virtual flat-rate slab for BESCOM-style bills ---
    # If the model found no slab table but we have energy_charges + units_kwh,
    # we can derive the effective rate and give the slab engine something to work
    # with. This makes the marginal-cost and slab-bar display meaningful.
    if not slabs:
        kwh = out.get("units_kwh")
        ec = out.get("energy_charges")
        if kwh and kwh > 0 and ec and ec > 0:
            implied_rate = round(ec / kwh, 4)
            slabs = [{
                "from_units": 0.0,
                "to_units": None,       # open-ended = single flat slab
                "units_charged": kwh,
                "rate": implied_rate,
                "amount": round(ec, 2),
            }]
            out["_virtual_slab"] = True  # flag so the UI can note this

    out["slabs"] = slabs
    return out


def _available_vision_models(api_key: str) -> list:
    """Ask Groq which models are currently live and filter to our vision chain.

    Falls back to the full static chain if the models endpoint is unreachable,
    so a network hiccup during startup never breaks extraction.
    """
    try:
        resp = requests.get(
            GROQ_MODELS_URL,
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=8,
        )
        if resp.status_code == 200:
            live = {m["id"] for m in resp.json().get("data", [])}
            ordered = [m for m in VISION_MODEL_CHAIN if m in live]
            if ordered:
                _log("model-discovery", f"live vision models: {ordered}")
                return ordered
    except Exception as exc:
        _log("model-discovery-error", str(exc))
    # Groq endpoint unreachable or returned no matching models — use full static chain.
    # The chain is ordered most-available-first so this is safe.
    _log("model-discovery", "using static chain (discovery unavailable)")
    return list(VISION_MODEL_CHAIN)


def _try_one_model(model: str, messages: list, api_key: str) -> tuple:
    """Call one model. Returns (data_dict_or_None, should_fallback: bool, error_msg).

    should_fallback=True  → model unavailable, try next in chain.
    should_fallback=False → hard error (key, rate limit, bad image) → raise immediately.
    """
    try:
        resp = requests.post(
            GROQ_API_URL,
            headers={"Authorization": f"Bearer {api_key}",
                     "Content-Type": "application/json"},
            json={"model": model, "messages": messages,
                  "temperature": 0, "max_tokens": 2048},
            timeout=90,
        )
    except requests.RequestException as exc:
        _log(f"network-error model={model}", str(exc))
        return None, True, f"network: {exc}"

    _log(f"raw model={model}", resp.text[:6000])

    if resp.status_code == 429:
        # Rate-limited on this model — try the next one (different quota bucket)
        return None, True, "rate_limit"
    if resp.status_code in (401, 403):
        # Key is bad — no point trying other models
        raise ExtractionError(
            "The vision service rejected your API key. "
            "Check GROQ_API_KEY in backend/.env or enter the bill manually.",
            code="bad_key", status=502)
    if resp.status_code in (404, 422, 503):
        # Model not found / unavailable → try next
        return None, True, f"model_unavailable({resp.status_code})"
    if resp.status_code >= 400:
        return None, True, f"http_{resp.status_code}"

    try:
        content = resp.json()["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError):
        return None, True, "unparseable_response"

    text = _strip_fences(content)
    try:
        data = json.loads(text)
    except ValueError:
        return None, False, "malformed_json"   # got a response but bad JSON → retry prompt, don't fallback

    if not isinstance(data, dict):
        return None, False, "malformed_json"

    return data, False, None


def extract_bill(image_bytes: bytes) -> dict:
    """Call Groq vision with automatic model fallback and return a normalised draft.

    Tries each model in VISION_MODEL_CHAIN in order. For each model it attempts
    up to 2 prompt variants (original + stricter retry on malformed JSON).
    Raises ExtractionError only when all models are exhausted or on a hard error
    (bad key). The router converts ExtractionError to a user-friendly HTTP response
    with a manual-entry fallback so the demo never dead-ends.
    """
    api_key = os.environ.get("GROQ_API_KEY")
    if not api_key:
        raise ExtractionError(
            "GROQ_API_KEY is not set. Add it to backend/.env — "
            "you can still enter the bill manually in the meantime.",
            code="no_api_key", status=503)

    # Respect an explicit override, otherwise use the auto-discovered chain
    explicit = os.environ.get("GROQ_VISION_MODEL") or os.environ.get("GROQ_MODEL")
    models = [explicit] if explicit else _available_vision_models(api_key)

    b64 = base64.b64encode(image_bytes).decode("ascii")
    base_messages = [{"role": "user", "content": [
        {"type": "text", "text": PROMPT},
        {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}},
    ]}]
    retry_messages = base_messages + [
        {"role": "assistant", "content": "{}"},
        {"role": "user", "content": RETRY_SUFFIX},
    ]

    last_err = "no_models_tried"
    tried = []

    for model in models:
        tried.append(model)

        # Attempt 1 — normal prompt
        data, should_fallback, err = _try_one_model(model, base_messages, api_key)
        if should_fallback:
            _log(f"fallback model={model}", err or "")
            last_err = err or last_err
            continue

        # Attempt 2 — stricter retry if JSON was malformed
        if data is None and not should_fallback:
            data, should_fallback2, err2 = _try_one_model(model, retry_messages, api_key)
            if data is None:
                last_err = err2 or last_err
                if should_fallback2:
                    continue   # give up on this model
                # Both attempts gave bad JSON — try next model anyway
                continue

        if data is not None:
            draft = _normalize(data)
            draft["extraction_model"] = model
            _log(f"success model={model}", f"units={draft.get('units_kwh')}")

            if draft.get("not_electricity_bill"):
                raise ExtractionError(
                    "That image doesn't look like an electricity bill (it may be a hospital "
                    "invoice, receipt, or other document). Please upload a photo of your "
                    "electricity bill, or use the manual entry form.",
                    code="not_electricity_bill", status=400)
            return draft

    # All models exhausted
    _log("all-models-failed", f"tried={tried} last_err={last_err}")
    raise ExtractionError(
        f"All vision models are currently unavailable (tried: {', '.join(tried)}). "
        "This is a temporary Groq outage. You can enter the bill values manually — "
        "every calculation still works without the photo.",
        code="vision_unavailable", status=503)


def probe_vision_models(api_key: str | None = None) -> dict:
    """Health-check: return which vision models are live right now.

    Called by GET /api/health/models so the UI can show a status badge.
    """
    key = api_key or os.environ.get("GROQ_API_KEY", "")
    if not key:
        return {"ok": False, "reason": "no_api_key", "models": []}
    available = _available_vision_models(key)
    return {"ok": bool(available), "models": available,
            "primary": available[0] if available else None}

