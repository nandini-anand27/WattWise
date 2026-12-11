"""Misc routes: what-if simulator, history insights, sample-data seeding."""
from fastapi import APIRouter
from pydantic import BaseModel
from typing import List, Optional

from db import get_db
from services.savings_engine import appliance_monthly_kwh, EMISSION_FACTOR_KG_PER_KWH
from services.tariffs import tariff_for_bill, tariff_rows_for, fixed_charge_for
from services.slab_engine import normalize_tariff, cost, slab_breakdown
from services import seed

router = APIRouter(prefix="/api", tags=["misc"])


class SimAppliance(BaseModel):
    name: str
    wattage: float
    hours_per_day: float
    quantity: int = 1


class SimulateIn(BaseModel):
    bill_id: Optional[int] = None
    units: float                      # billed units (ground truth)
    utility: Optional[str] = None
    before: List[SimAppliance] = []    # current appliance usage
    after: List[SimAppliance] = []     # simulated usage (AC temp / geyser minutes already folded into hours by the UI)


@router.post("/simulate")
def simulate(body: SimulateIn):
    """Recompute the next bill for a simulated appliance profile through the slab engine."""
    conn = get_db()
    try:
        bill = None
        if body.bill_id:
            bill = conn.execute("SELECT * FROM bills WHERE id = ?", (body.bill_id,)).fetchone()
        if bill:
            tariff, fixed = tariff_for_bill(conn, bill)
        else:
            rows = tariff_rows_for(conn, body.utility)
            tariff, fixed = normalize_tariff(rows), fixed_charge_for(rows)

        before_kwh = sum(appliance_monthly_kwh(a.wattage, a.hours_per_day, a.quantity) for a in body.before)
        after_kwh = sum(appliance_monthly_kwh(a.wattage, a.hours_per_day, a.quantity) for a in body.after)
        delta = round(after_kwh - before_kwh, 2)
        units_before = max(0.0, float(body.units or 0))
        units_after = max(0.0, round(units_before + delta, 2))
        cost_before = cost(units_before, tariff, fixed)
        cost_after = cost(units_after, tariff, fixed)
        return {
            "units_before": units_before,
            "units_after": units_after,
            "delta_units": delta,
            "cost_before": cost_before,
            "cost_after": cost_after,
            "cost_delta": round(cost_after - cost_before, 2),
            "co2_before": round(units_before * EMISSION_FACTOR_KG_PER_KWH, 1),
            "co2_after": round(units_after * EMISSION_FACTOR_KG_PER_KWH, 1),
            "co2_delta": round((units_after - units_before) * EMISSION_FACTOR_KG_PER_KWH, 1),
            "slabs_before": slab_breakdown(units_before, tariff, fixed),
            "slabs_after": slab_breakdown(units_after, tariff, fixed),
            "estimated_before_kwh": round(before_kwh, 2),
            "estimated_after_kwh": round(after_kwh, 2),
        }
    finally:
        conn.close()


SEASON_REASON = {
    "summer": "Summer heat — AC and cooler hours climb steeply.",
    "monsoon": "Monsoon humidity — AC use stays high even as fans slow down.",
    "winter": "Winter — geysers and room heaters add a hidden slab jump.",
    "mild": "Milder weather — check whether a new appliance joined the house.",
}


def _season(month: str) -> str:
    m = int(month.split("-")[1])
    if m in (3, 4, 5, 6):
        return "summer"
    if m in (7, 8, 9):
        return "monsoon"
    if m in (10, 11, 12, 1, 2):
        return "winter"
    return "mild"


@router.get("/insights")
def insights():
    """Trend insights: peak month, biggest jump + likely reason, next-month prediction."""
    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT id, billing_month, units_kwh, amount_total, fixed_charges, utility FROM bills "
            "ORDER BY billing_month ASC").fetchall()
        series = [dict(r) for r in rows]
        if not series:
            return {"series": [], "peak": None, "biggest_jump": None, "prediction": None}

        peak = max(series, key=lambda r: r["units_kwh"] or 0)
        jump = None
        for prev, cur in zip(series, series[1:]):
            diff = (cur["units_kwh"] or 0) - (prev["units_kwh"] or 0)
            if jump is None or diff > jump["jump_units"]:
                jump = {"from_month": prev["billing_month"], "to_month": cur["billing_month"],
                        "jump_units": round(diff, 1)}
        if jump:
            jump["reason"] = SEASON_REASON[_season(jump["to_month"])]

        # Next-month prediction: least-squares fit over the last <=6 months.
        recent = series[-6:]
        n = len(recent)
        xs = list(range(n))
        ys = [r["units_kwh"] or 0 for r in recent]
        mean_x, mean_y = sum(xs) / n, sum(ys) / n
        denom = sum((x - mean_x) ** 2 for x in xs) or 1
        slope = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys)) / denom
        intercept = mean_y - slope * mean_x
        predicted_units = max(0.0, intercept + slope * n)

        last = series[-1]
        tariff, fixed = tariff_for_bill(conn, last)
        predicted_rupees = cost(predicted_units, tariff, fixed)
        prediction = {
            "next_month_label": _next_month_label(last["billing_month"]),
            "units": round(predicted_units, 1),
            "rupees": predicted_rupees,
            "co2_kg": round(predicted_units * EMISSION_FACTOR_KG_PER_KWH, 1),
            "basis": f"trend over the last {n} bill(s)",
        }
        mom = []
        for prev, cur in zip(series, series[1:]):
            pu, cu = prev["units_kwh"] or 0, cur["units_kwh"] or 0
            mom.append({"month": cur["billing_month"],
                        "change_units": round(cu - pu, 1),
                        "change_pct": round((cu - pu) / pu * 100, 1) if pu else None})
        return {"series": series, "peak": peak, "biggest_jump": jump,
                "prediction": prediction, "month_over_month": mom,
                "emission_factor": EMISSION_FACTOR_KG_PER_KWH}
    finally:
        conn.close()


def _next_month_label(month: str) -> str:
    y, m = int(month.split("-")[0]), int(month.split("-")[1])
    if m == 12:
        return f"{y + 1}-01"
    return f"{y}-{m + 1:02d}"


class SampleIn(BaseModel):
    clear: bool = False


@router.post("/sample-data")
def sample_data(body: SampleIn):
    conn = get_db()
    try:
        if body.clear:
            n = seed.clear_sample_bills(conn)
            return {"cleared": n}
        added = seed.seed_sample_bills(conn)
        return {"added": added,
                "note": "Sample bills are labelled is_sample=1 and clearly marked in the UI."}
    finally:
        conn.close()
