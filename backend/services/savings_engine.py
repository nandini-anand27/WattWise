"""Savings / recommendation engine.

Deterministic: no LLM produces any number on this path. Given a bill's units,
a tariff, and the appliances the user actually owns, it computes per-action
kWh saved, slab-aware rupees saved, and CO2 saved (India grid emission factor).

Emission factor: 0.82 kg CO2 / kWh — India grid average (CEA published
emission factors hover around this value; kept configurable via env).
"""
import os
import math

EMISSION_FACTOR_KG_PER_KWH = float(os.environ.get("WATTWISE_CO2_FACTOR", "0.82"))
DAYS_PER_MONTH = 30.0

# Fun-but-defensible equivalents (per month figure -> relatable unit)
KG_CO2_PER_TREE_PER_YEAR = 21.0      # a mature tree absorbs ~21 kg CO2/year
KG_CO2_PER_KM_DRIVEN = 0.171         # typical Indian petrol car, kg CO2/km


def appliance_monthly_kwh(wattage: float, hours_per_day: float, quantity: int = 1) -> float:
    """kWh/month for one appliance line-item: W x h/day x 30 days x qty / 1000."""
    try:
        return float(wattage or 0) * float(hours_per_day or 0) * DAYS_PER_MONTH * max(1, int(quantity or 1)) / 1000.0
    except (TypeError, ValueError):
        return 0.0


def appliance_breakdown(appliances: list, billed_units: float) -> dict:
    """Estimate each appliance's share of the bill, then scale so the total
    equals the billed kWh. Scaling keeps the donut chart honest: billed units
    are ground truth; per-appliance estimates are proportional shares.
    """
    billed_units = float(billed_units or 0)
    items = []
    for a in appliances or []:
        kwh = appliance_monthly_kwh(a.get("wattage"), a.get("hours_per_day"), a.get("quantity"))
        if kwh <= 0:
            continue
        items.append({
            "name": a.get("name"),
            "wattage": a.get("wattage"),
            "hours_per_day": a.get("hours_per_day"),
            "quantity": int(a.get("quantity") or 1),
            "estimated_kwh": round(kwh, 2),
        })
    raw_total = sum(i["estimated_kwh"] for i in items)
    scale = (billed_units / raw_total) if raw_total > 0 else 1.0
    for i in items:
        i["scaled_kwh"] = round(i["estimated_kwh"] * scale, 2)
    # Reconcile rounding drift onto the largest item so totals match exactly.
    drift = round(billed_units - sum(i["scaled_kwh"] for i in items), 2)
    if items and abs(drift) >= 0.01:
        items[0]["scaled_kwh"] = round(items[0]["scaled_kwh"] + drift, 2)
    off_target = raw_total <= 0 or not (0.5 <= raw_total / billed_units <= 2.0) if billed_units > 0 else False
    return {
        "items": items,
        "raw_estimated_total": round(raw_total, 2),
        "billed_units": billed_units,
        "scaling_factor": round(scale, 3),
        "estimate_off_target": bool(off_target),
        "note": "Estimates are scaled to match your bill." if items else None,
    }


def recommendations_for(units: float, tariff: list, fixed_charge: float, appliances: list, actions: list) -> list:
    """Rank saving actions for appliances the user actually owns."""
    from services.slab_engine import saving_rupees  # local import keeps module pure for tests

    owned = {a.get("name"): a for a in appliances or []}
    by_appliance = {}
    for act in actions or []:
        by_appliance.setdefault(act.get("appliance"), []).append(act)

    recs = []
    for name, app in owned.items():
        app_kwh = appliance_monthly_kwh(app.get("wattage"), app.get("hours_per_day"), app.get("quantity"))
        if app_kwh <= 0:
            continue
        for act in by_appliance.get(name, []):
            frac = max(0.0, min(1.0, float(act.get("saving_fraction") or 0)))
            kwh_saved = round(app_kwh * frac, 2)
            if kwh_saved <= 0:
                continue
            rupees = saving_rupees(units, kwh_saved, tariff, fixed_charge)
            co2 = round(kwh_saved * EMISSION_FACTOR_KG_PER_KWH, 2)
            recs.append({
                "appliance": name,
                "action": act.get("action"),
                "kwh_saved": kwh_saved,
                "rupees_saved": rupees,
                "co2_saved": co2,
                "appliance_monthly_kwh": round(app_kwh, 2),
            })
    recs.sort(key=lambda r: r["rupees_saved"], reverse=True)
    return recs


def co2_equivalents(co2_kg_per_month: float) -> dict:
    """Translate monthly kg CO2 into relatable yearly equivalents."""
    per_year = float(co2_kg_per_month or 0) * 12.0
    return {
        "co2_kg_per_month": round(float(co2_kg_per_month or 0), 2),
        "trees_per_year": round(per_year / KG_CO2_PER_TREE_PER_YEAR, 1),
        "km_not_driven_per_year": round(per_year / KG_CO2_PER_KM_DRIVEN, 0),
    }
