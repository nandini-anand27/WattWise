"""Extra routes powering the 10 new features:
  POST /api/bills/{id}/explain     — LLM plain-English bill explanation
  GET  /api/bills/{id}/score       — deterministic bill health score
  GET  /api/bills/{id}/neighbours  — peer benchmark comparison
  GET  /api/bills/{id}/forecast    — seasonal forecast banner
  GET  /api/leaderboard            — hostel/room leaderboard
  GET  /api/carbon-offset          — offset cost for the saved CO2
"""
import os, json, re, base64, time, requests
from fastapi import APIRouter
from pydantic import BaseModel
from typing import Optional

from db import get_db, LOG_DIR
from services.tariffs import tariff_for_bill
from services.slab_engine import slab_breakdown
from services.savings_engine import EMISSION_FACTOR_KG_PER_KWH

router = APIRouter(prefix="/api", tags=["extras"])

GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
TEXT_MODEL   = "qwen/qwen3.8-27b"   # fastest text model available on free tier
OFFSET_PRICE_PER_TONNE = 1350.0     # India voluntary carbon market ~₹1,350/tonne (mid-2026 estimate)

LOG_FILE = os.path.join(LOG_DIR, "groq_raw.log")

def _log(tag, text):
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(f"\n===== {tag} {time.strftime('%Y-%m-%d %H:%M:%S')} =====\n{str(text)[:2000]}\n")
    except OSError:
        pass

def _groq_text(prompt: str, max_tokens=400) -> str:
    key = os.environ.get("GROQ_API_KEY", "")
    if not key:
        return ""
    try:
        r = requests.post(GROQ_API_URL,
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json={"model": TEXT_MODEL, "messages": [{"role": "user", "content": prompt}],
                  "temperature": 0.7, "max_tokens": max_tokens},
            timeout=30)
        _log("explain", r.text[:800])
        if r.status_code == 200:
            return r.json()["choices"][0]["message"]["content"].strip()
    except Exception as e:
        _log("explain-error", str(e))
    return ""

# ── Peer benchmarks by sanctioned load (kW) ──────────────────────────────────
# Source: typical urban Indian domestic consumption data (conservative estimates)
PEER_BENCHMARKS = {
    1:  {"label": "1 kW (small flat)",    "avg_units": 90,  "low": 50,  "high": 140},
    2:  {"label": "2 kW (1–2 BHK)",       "avg_units": 170, "low": 100, "high": 250},
    3:  {"label": "3 kW (2–3 BHK)",       "avg_units": 290, "low": 180, "high": 420},
    5:  {"label": "5 kW (3–4 BHK)",       "avg_units": 420, "low": 250, "high": 620},
    10: {"label": "10 kW (large home)",   "avg_units": 700, "low": 400, "high": 1100},
}

def _get_peer(load_kw):
    if not load_kw:
        return PEER_BENCHMARKS[3]
    kw = int(round(float(load_kw)))
    for k in sorted(PEER_BENCHMARKS):
        if kw <= k:
            return PEER_BENCHMARKS[k]
    return PEER_BENCHMARKS[10]

SEASON_HINTS = {
    "01": ("winter", "Expect geyser use to stay high. Watch out for room-heater additions."),
    "02": ("winter", "Late winter — geyser season. Consider reducing thermostat to 50°C."),
    "03": ("spring", "Transition month. AC may start climbing toward end of month."),
    "04": ("summer", "Early summer — AC season begins. Set to 24°C now before habits form."),
    "05": ("summer", "Peak AC season. This is typically the highest bill month of the year."),
    "06": ("summer", "Pre-monsoon heat peak. AC runs longest this month — set 24°C + clean filters."),
    "07": ("monsoon", "Monsoon — humidity keeps AC running despite cooler air. Fan mode saves 15%."),
    "08": ("monsoon", "Mid-monsoon. Run the AC on fan-only mode at night to cut 20–30% of AC units."),
    "09": ("post-monsoon", "Monsoon ending. Good month to do an AC service before shutting down for winter."),
    "10": ("mild", "Comfortable weather. If your bill is still high, check for standby loads."),
    "11": ("mild", "Pre-winter. Geyser use starts rising — a 10-min cycle is enough for most households."),
    "12": ("winter", "Winter peak. Geysers and room heaters together can add 80–120 kWh this month."),
}

# ── Health score ──────────────────────────────────────────────────────────────
def _health_score(units, sa, bill) -> dict:
    """0–100 score based on slab position, efficiency vs peers, and marginal rate."""
    score = 100
    reasons = []

    # Penalise for being in an upper slab
    if sa["marginal_rate"] and sa["avg_rate_per_unit"]:
        ratio = sa["marginal_rate"] / sa["avg_rate_per_unit"]
        if ratio > 1.4:
            penalty = min(25, int((ratio - 1.0) * 30))
            score -= penalty
            reasons.append(f"Your marginal rate (₹{sa['marginal_rate']:.2f}) is {int((ratio-1)*100)}% above your average — you're deep in an upper slab.")

    # Penalise vs peers
    peer = _get_peer(bill.get("sanctioned_load"))
    avg = peer["avg_units"]
    if units > avg * 1.3:
        pct = int((units / avg - 1) * 100)
        penalty = min(25, pct // 5)
        score -= penalty
        reasons.append(f"You use {pct}% more than the average {peer['label']} household ({avg} units/month).")
    elif units < avg * 0.8:
        score = min(100, score + 5)
        reasons.append(f"You use less than average for a {peer['label']} home — good efficiency baseline.")

    # Penalise for being close to the next slab (within 10%)
    if sa.get("next_threshold") and sa.get("units_to_next_slab") is not None:
        gap_pct = sa["units_to_next_slab"] / sa["next_threshold"] * 100
        if gap_pct < 10:
            score -= 15
            reasons.append(f"You are only {sa['units_to_next_slab']} units from the next tariff slab — a small change could push you over.")

    score = max(0, min(100, score))
    if score >= 80: grade, color = "A", "eco"
    elif score >= 60: grade, color = "B", "amber"
    elif score >= 40: grade, color = "C", "orange"
    else: grade, color = "D", "red"

    return {"score": score, "grade": grade, "color": color, "reasons": reasons, "peer": peer}


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("/bills/{bill_id}/explain")
def explain_bill(bill_id: int):
    """Generate a plain-English paragraph explaining this bill using the LLM.
    Numbers come from the slab engine; the LLM only phrases the explanation."""
    conn = get_db()
    try:
        bill = conn.execute("SELECT * FROM bills WHERE id=?", (bill_id,)).fetchone()
        if not bill:
            return {"explanation": None}
        bill = dict(bill)
        tariff, fixed = tariff_for_bill(conn, bill)
        sa = slab_breakdown(bill["units_kwh"] or 0, tariff, fixed)

        # Build the prompt with real numbers — LLM cannot invent any figures
        last = conn.execute(
            "SELECT units_kwh, billing_month FROM bills WHERE id < ? AND is_sample = ? ORDER BY id DESC LIMIT 1",
            (bill_id, bill["is_sample"])).fetchone()
        mom_text = ""
        if last:
            diff = (bill["units_kwh"] or 0) - (last["units_kwh"] or 0)
            mom_text = f"It is {abs(int(diff))} units {'higher' if diff>0 else 'lower'} than the previous month ({last['billing_month']})."

        prompt = f"""You are a friendly energy advisor explaining an Indian electricity bill in 3 short sentences.
Use ONLY these facts (do not invent any numbers):
- Utility: {bill['utility'] or 'Unknown'}
- Billing month: {bill['billing_month'] or 'Unknown'}
- Units consumed: {bill['units_kwh']} kWh
- Total bill: ₹{bill['amount_total']}
- Marginal rate: ₹{sa['marginal_rate']:.2f}/unit (the cost of their last unit)
- Average rate: ₹{sa['avg_rate_per_unit']:.2f}/unit
- Units to next slab: {sa.get('units_to_next_slab', 'N/A')}
- {mom_text}
- Month: {(bill['billing_month'] or '2026-01').split('-')[1]}

Write 3 sentences: 1) what the bill shows, 2) what the marginal rate means for them, 3) one specific action they should take this month based on the season. Keep it warm and clear, no jargon."""

        text = _groq_text(prompt, 200)
        if not text:
            # Deterministic fallback — no LLM needed
            text = (f"Your {bill['billing_month']} bill is ₹{bill['amount_total']} for {bill['units_kwh']} kWh. "
                    f"Your last unit cost ₹{sa['marginal_rate']:.2f} — {int((sa['marginal_rate']/sa['avg_rate_per_unit']-1)*100)}% above your average rate. "
                    + (f"You are {sa['units_to_next_slab']} units below the next slab — staying below it this month saves ₹{sa.get('extra_rupees_per_unit_on_crossing',0)*sa['units_to_next_slab']:.0f}."
                       if sa.get('units_to_next_slab') else "You are already in the top slab — every unit saved matters most right now."))
        return {"explanation": text}
    finally:
        conn.close()


@router.get("/bills/{bill_id}/score")
def bill_score(bill_id: int):
    conn = get_db()
    try:
        bill = conn.execute("SELECT * FROM bills WHERE id=?", (bill_id,)).fetchone()
        if not bill:
            return {"score": None}
        bill = dict(bill)
        tariff, fixed = tariff_for_bill(conn, bill)
        sa = slab_breakdown(bill["units_kwh"] or 0, tariff, fixed)
        return _health_score(bill["units_kwh"] or 0, sa, bill)
    finally:
        conn.close()


@router.get("/bills/{bill_id}/neighbours")
def neighbours(bill_id: int):
    conn = get_db()
    try:
        bill = conn.execute("SELECT * FROM bills WHERE id=?", (bill_id,)).fetchone()
        if not bill:
            return {}
        bill = dict(bill)
        units = bill["units_kwh"] or 0
        peer = _get_peer(bill.get("sanctioned_load"))
        avg = peer["avg_units"]
        pct_diff = round((units / avg - 1) * 100, 1) if avg else 0
        return {
            "your_units": units,
            "peer_avg": avg,
            "peer_low": peer["low"],
            "peer_high": peer["high"],
            "peer_label": peer["label"],
            "pct_vs_avg": pct_diff,
            "above_avg": units > avg,
            "message": (
                f"{abs(pct_diff):.0f}% {'above' if pct_diff>0 else 'below'} the average "
                f"{peer['label']} home ({avg} units/month)"
            ),
        }
    finally:
        conn.close()


@router.get("/bills/{bill_id}/forecast")
def forecast(bill_id: int):
    conn = get_db()
    try:
        bill = conn.execute("SELECT * FROM bills WHERE id=?", (bill_id,)).fetchone()
        if not bill:
            return {}
        month_str = (dict(bill).get("billing_month") or "2026-01").split("-")
        mm = month_str[1] if len(month_str) > 1 else "01"
        season, hint = SEASON_HINTS.get(mm, ("mild", "Keep an eye on standby loads this month."))
        # next month
        y, m = int(month_str[0]), int(mm)
        nm = m + 1 if m < 12 else 1
        ny = y if m < 12 else y + 1
        next_mm = f"{nm:02d}"
        next_season, next_hint = SEASON_HINTS.get(next_mm, SEASON_HINTS["01"])
        return {
            "current_season": season,
            "current_hint": hint,
            "next_month": f"{ny}-{next_mm}",
            "next_season": next_season,
            "next_hint": next_hint,
        }
    finally:
        conn.close()


@router.get("/carbon-offset")
def carbon_offset(co2_kg: float = 0):
    """Return the voluntary market offset cost for a given kg of CO2."""
    tonnes = co2_kg / 1000.0
    cost = round(tonnes * OFFSET_PRICE_PER_TONNE, 2)
    return {
        "co2_kg": co2_kg,
        "co2_tonnes": round(tonnes, 4),
        "offset_cost_rs": cost,
        "price_per_tonne_rs": OFFSET_PRICE_PER_TONNE,
        "note": "India voluntary carbon market estimate (mid-2026). Actual prices vary by project type.",
    }


# ── Hostel leaderboard ────────────────────────────────────────────────────────
class RoomIn(BaseModel):
    name: str
    units: float
    prev_units: Optional[float] = None

@router.post("/leaderboard")
def leaderboard(rooms: list[RoomIn]):
    """Rank rooms by month-over-month improvement. Accepts 2–20 rooms."""
    results = []
    for r in rooms:
        reduction = None
        reduction_pct = None
        if r.prev_units and r.prev_units > 0:
            reduction = round(r.prev_units - r.units, 1)
            reduction_pct = round(reduction / r.prev_units * 100, 1)
        results.append({
            "name": r.name,
            "units": r.units,
            "prev_units": r.prev_units,
            "reduction": reduction,
            "reduction_pct": reduction_pct,
            "co2_kg": round(r.units * EMISSION_FACTOR_KG_PER_KWH, 1),
        })
    # Sort: biggest reduction first; rooms with no previous data go last
    results.sort(key=lambda x: (x["reduction"] is None, -(x["reduction"] or 0)))
    for i, r in enumerate(results):
        r["rank"] = i + 1
        r["medal"] = ["🥇", "🥈", "🥉"][i] if i < 3 else f"#{i+1}"
    return {"rooms": results, "count": len(results)}
