"""Tariff slab engine.

Pure functions only (no DB imports) so the math is trivially unit-testable.
A tariff is a list of rows: {from_units, to_units (None = open-ended), rate}.
Slabs are treated as half-open ranges [from, to); the top slab has to=None.
"""
from typing import List, Optional


def normalize_tariff(rows: List[dict]) -> List[dict]:
    """Sort by from_units and drop malformed rows."""
    out = []
    for r in rows or []:
        try:
            rate = float(r.get("rate"))
            frm = float(r.get("from_units") or 0)
        except (TypeError, ValueError):
            continue
        if rate < 0:
            continue
        to = r.get("to_units")
        try:
            to = None if to is None else float(to)
        except (TypeError, ValueError):
            to = None
        out.append({"from_units": frm, "to_units": to, "rate": rate})
    out.sort(key=lambda r: r["from_units"])
    return out


def _slab_capacity(row: dict) -> float:
    """Units that fit inside one slab (inf for the open-ended top slab)."""
    if row["to_units"] is None:
        return float("inf")
    return max(0.0, row["to_units"] - row["from_units"])


def energy_cost(units: float, tariff: List[dict]) -> float:
    """Rupees of energy charge only (no fixed charge) for `units` kWh."""
    tariff = normalize_tariff(tariff)
    if not tariff or units <= 0:
        return 0.0
    remaining, total = float(units), 0.0
    for row in tariff:
        if remaining <= 0:
            break
        take = min(remaining, _slab_capacity(row))
        total += take * row["rate"]
        remaining -= take
    # Overflow beyond the last defined slab is billed at the top slab's rate.
    if remaining > 0 and tariff:
        total += remaining * tariff[-1]["rate"]
    return round(total, 2)


def cost(units: float, tariff: List[dict], fixed_charge: float = 0.0) -> float:
    """Full bill cost: energy through slabs plus the fixed charge (only when consuming)."""
    if units <= 0:
        return 0.0
    return round(energy_cost(units, tariff) + float(fixed_charge or 0), 2)


def slab_breakdown(units: float, tariff: List[dict], fixed_charge: float = 0.0) -> dict:
    """Full slab analysis for a month's consumption.

    Returns per-slab allocation, average/marginal rates, and the distance to
    the next slab threshold (the two numbers that actually change behaviour).
    """
    tariff = normalize_tariff(tariff)
    units = max(0.0, float(units or 0))
    slabs, remaining = [], units
    current_idx = None
    for i, row in enumerate(tariff):
        cap = _slab_capacity(row)
        take = min(remaining, cap)
        charged_into = remaining > 0 and take > 0
        if charged_into:
            current_idx = i  # the last slab that billed units is where the user sits
        amount = round(take * row["rate"], 2)
        slabs.append({
            "from_units": row["from_units"],
            "to_units": row["to_units"],
            "units_charged": round(take, 2),
            "rate": row["rate"],
            "amount": amount,
        })
        remaining -= take
        if remaining <= 1e-9:
            # keep walking only far enough to expose the *next* slab threshold
            if i + 1 < len(tariff):
                nxt = tariff[i + 1]
                slabs.append({
                    "from_units": nxt["from_units"], "to_units": nxt["to_units"],
                    "units_charged": 0, "rate": nxt["rate"], "amount": 0,
                })
            break
    energy = energy_cost(units, tariff)
    total = round(energy + (float(fixed_charge or 0) if units > 0 else 0), 2)
    avg_rate = round(energy / units, 4) if units > 0 else 0.0
    # marginal rate: rate of the slab the user is currently inside
    marginal = 0.0
    next_threshold = None
    next_rate = None
    units_to_next = None
    if tariff and units > 0:
        idx = current_idx if current_idx is not None else len(tariff) - 1
        idx = min(idx, len(tariff) - 1)
        marginal = tariff[idx]["rate"]
        if idx + 1 < len(tariff):
            nxt = tariff[idx + 1]
            next_threshold = nxt["from_units"]
            next_rate = nxt["rate"]
            units_to_next = round(max(0.0, next_threshold - units), 1)
    return {
        "slabs": slabs,
        "energy_charges": energy,
        "fixed_charge": float(fixed_charge or 0),
        "total": total,
        "avg_rate_per_unit": avg_rate,
        "marginal_rate": marginal,
        "next_threshold": next_threshold,
        "next_rate": next_rate,
        "units_to_next_slab": units_to_next,
        "extra_rupees_per_unit_on_crossing": round(next_rate - marginal, 2) if next_rate else None,
    }


def saving_rupees(units: float, kwh_saved: float, tariff: List[dict], fixed_charge: float = 0.0) -> float:
    """Rupees saved by consuming kwh_saved fewer units.

    Exact slab-aware difference: cost(units) - cost(units - kwh_saved). Because
    slabs are progressive, the saved units come off the most expensive slab
    first, which is exactly the behaviour we want to reflect in the UI.
    """
    kwh_saved = max(0.0, min(float(kwh_saved or 0), float(units or 0)))
    return round(cost(units, tariff, fixed_charge) - cost(units - kwh_saved, tariff, fixed_charge), 2)
