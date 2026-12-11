"""Tariff lookup helpers shared by routers and the analysis pipeline."""
from services.seed import DEFAULT_UTILITY, DEFAULT_TARIFF
from services.slab_engine import normalize_tariff


def tariff_rows_for(conn, utility):
    """Tariff rows for a utility, falling back to the seeded default table."""
    rows = conn.execute(
        "SELECT from_units, to_units, rate, fixed_charge FROM tariffs WHERE utility = ? ORDER BY from_units",
        (utility or DEFAULT_UTILITY,)).fetchall()
    if not rows:
        rows = conn.execute(
            "SELECT from_units, to_units, rate, fixed_charge FROM tariffs WHERE utility = ? ORDER BY from_units",
            (DEFAULT_UTILITY,)).fetchall()
    return [dict(r) for r in rows]


def fixed_charge_for(rows, fallback=None):
    for r in rows or []:
        fc = r.get("fixed_charge")
        if fc not in (None, "", 0):
            return float(fc)
    return float(fallback or 0)


def tariff_from_bill_slabs(slab_rows, fixed_fallback=0.0):
    """Build a normalized tariff from slab rows printed on a bill.

    Rows carry from/to/rate; gaps between consecutive slabs are closed by
    extending the previous slab's upper bound so every unit maps to a rate.
    """
    rows = [dict(r) for r in slab_rows if r.get("rate") is not None]
    rows.sort(key=lambda r: r.get("from_units") or 0)
    out = []
    prev_to = None
    for r in rows:
        frm = r.get("from_units")
        to = r.get("to_units")
        if prev_to is not None and frm is not None and frm > prev_to:
            # close the gap: previous slab now ends where this one starts
            if out:
                out[-1]["to_units"] = frm
        out.append({"from_units": frm if frm is not None else (prev_to or 0),
                    "to_units": to, "rate": float(r["rate"]),
                    "fixed_charge": fixed_fallback})
        prev_to = to if to is not None else None
    return normalize_tariff(out)


def tariff_for_bill(conn, bill):
    """Bill-printed slabs win; else the utility's stored tariff; else default."""
    slab_rows = conn.execute(
        "SELECT from_units, to_units, rate, units_charged FROM bill_slabs WHERE bill_id = ?",
        (bill["id"],)).fetchall()
    fixed = bill["fixed_charges"]
    if slab_rows:
        t = tariff_from_bill_slabs([dict(r) for r in slab_rows],
                                   fixed_fallback=(fixed if fixed else None))
        if t:
            return t, (float(fixed) if fixed else 0.0)
    rows = tariff_rows_for(conn, bill["utility"])
    return normalize_tariff(rows), fixed_charge_for(rows, fallback=(fixed or 0))


def upsert_utility_tariff(conn, utility, slab_rows, fixed_charge=0.0):
    """Replace the stored tariff for a utility from bill-printed slab rates."""
    utility = (utility or DEFAULT_UTILITY).strip() or DEFAULT_UTILITY
    conn.execute("DELETE FROM tariffs WHERE utility = ?", (utility,))
    for r in sorted(slab_rows, key=lambda x: x.get("from_units") or 0):
        conn.execute(
            "INSERT INTO tariffs (utility, from_units, to_units, rate, fixed_charge) VALUES (?,?,?,?,?)",
            (utility, r.get("from_units"), r.get("to_units"), float(r["rate"]), float(fixed_charge or 0)))
