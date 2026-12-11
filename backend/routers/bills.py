"""Bill routes: upload/extract, save confirmed bill, list, analysis, apply."""
import json
import os
import re
import uuid

from fastapi import APIRouter, HTTPException, UploadFile, File
from pydantic import BaseModel
from typing import Optional, List

from db import get_db, UPLOAD_DIR, now_iso
from routers.tariffs import put_tariff_payload
from services import seed
from services.groq_service import extract_bill, ExtractionError
from services.savings_engine import (
    appliance_breakdown, recommendations_for, co2_equivalents,
    EMISSION_FACTOR_KG_PER_KWH,
)
from services.tariffs import tariff_for_bill, upsert_utility_tariff
from services.slab_engine import slab_breakdown, cost, normalize_tariff

router = APIRouter(prefix="/api/bills", tags=["bills"])

ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".webp"}
MAX_BYTES = 8 * 1024 * 1024


class SlabIn(BaseModel):
    from_units: Optional[float] = None
    to_units: Optional[float] = None
    units_charged: Optional[float] = None
    rate: Optional[float] = None
    amount: Optional[float] = None


class BillIn(BaseModel):
    utility: Optional[str] = None
    billing_month: Optional[str] = None
    period_start: Optional[str] = None
    period_end: Optional[str] = None
    units_kwh: float
    previous_reading: Optional[float] = None
    current_reading: Optional[float] = None
    amount_total: Optional[float] = None
    energy_charges: Optional[float] = None
    fixed_charges: Optional[float] = None
    taxes: Optional[float] = None
    sanctioned_load: Optional[float] = None
    image_path: Optional[str] = None
    raw_json: Optional[dict] = None
    is_sample: bool = False
    slabs: Optional[List[SlabIn]] = None


class ApplyIn(BaseModel):
    action: str
    applied: bool


def _err(code: str, message: str, status: int):
    return HTTPException(status_code=status, detail={"code": code, "message": message})


@router.post("/upload")
def upload_bill(file: UploadFile = File(...)):
    """Image -> Groq vision -> draft JSON for the editable review form."""
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_EXT:
        raise _err("bad_image", "Please upload a JPG, PNG or WebP photo of the bill.", 400)
    data = file.file.read()
    if len(data) > MAX_BYTES:
        raise _err("bad_image", "That image is too large (over 8 MB). Try a smaller photo.", 400)
    if len(data) < 1024:
        raise _err("bad_image", "That file doesn't look like a real image.", 400)

    fname = f"{uuid.uuid4().hex}{ext}"
    path = os.path.join(UPLOAD_DIR, fname)
    with open(path, "wb") as f:
        f.write(data)

    try:
        draft = extract_bill(data)
    except ExtractionError as e:
        # not_electricity_bill is a user-facing 400 — image uploaded fine,
        # just the wrong document type. The UI will show the message inline.
        raise _err(e.code, str(e), e.status)
    draft["image_url"] = f"/uploads/{fname}"
    draft["image_path"] = path
    # Pass the virtual-slab note to the review form so it can hint the user.
    if draft.pop("_virtual_slab", False):
        draft["_note"] = (
            "No slab table was found on the bill (typical for BESCOM/Karnataka flat-rate LT1). "
            "A single virtual slab was derived from your energy charges and units. "
            "You can edit it in the slab table below, or leave it and the engine will use "
            "the stored tariff for this utility."
        )
    return draft


def _save_bill(conn, b: BillIn) -> int:
    slabs = [s.dict() for s in (b.slabs or []) if s.rate is not None]
    fixed = b.fixed_charges if b.fixed_charges is not None else 0.0
    # Build/refresh the utility tariff from bill-printed slab rates when present.
    tariff = None
    if slabs and b.utility:
        from services.tariffs import tariff_from_bill_slabs
        tariff = tariff_from_bill_slabs(slabs, fixed_fallback=fixed)
        upsert_utility_tariff(conn, b.utility, slabs, fixed)
    amount = b.amount_total
    energy = b.energy_charges
    if tariff and b.units_kwh:
        if energy is None:
            energy = cost(b.units_kwh, normalize_tariff(tariff), 0)  # energy-only part
        if amount is None:
            amount = cost(b.units_kwh, normalize_tariff(tariff), fixed)
    cur = conn.execute(
        "INSERT INTO bills (utility, consumer_name, billing_month, period_start, period_end, units_kwh, "
        "previous_reading, current_reading, amount_total, energy_charges, fixed_charges, taxes, "
        "sanctioned_load, image_path, raw_json, is_sample, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (b.utility, None, b.billing_month, b.period_start, b.period_end, b.units_kwh,
         b.previous_reading, b.current_reading, amount, energy, b.fixed_charges, b.taxes,
         b.sanctioned_load, b.image_path,
         json.dumps(b.raw_json or {}), 1 if b.is_sample else 0, now_iso()))
    bill_id = cur.lastrowid
    for s in slabs:
        conn.execute(
            "INSERT INTO bill_slabs (bill_id, from_units, to_units, units_charged, rate, amount) VALUES (?,?,?,?,?,?)",
            (bill_id, s.get("from_units"), s.get("to_units"), s.get("units_charged"),
             s.get("rate"), s.get("amount")))
    conn.commit()
    return bill_id


@router.post("")
def save_bill(b: BillIn):
    if not b.units_kwh or b.units_kwh <= 0:
        raise _err("bad_units", "Units consumed (kWh) is required before saving.", 400)
    if b.billing_month and not re.fullmatch(r"\d{4}-\d{2}", b.billing_month):
        raise _err("bad_month", "Billing month must look like YYYY-MM.", 400)
    conn = get_db()
    try:
        return {"id": _save_bill(conn, b)}
    finally:
        conn.close()


@router.get("")
def list_bills():
    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT id, utility, billing_month, period_start, period_end, units_kwh, amount_total, "
            "energy_charges, fixed_charges, taxes, sanctioned_load, image_path, is_sample, created_at "
            "FROM bills ORDER BY billing_month DESC, id DESC").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


@router.delete("/{bill_id}")
def delete_bill(bill_id: int):
    conn = get_db()
    try:
        conn.execute("DELETE FROM bill_slabs WHERE bill_id = ?", (bill_id,))
        conn.execute("DELETE FROM recommendations WHERE bill_id = ?", (bill_id,))
        conn.execute("DELETE FROM bills WHERE id = ?", (bill_id,))
        conn.commit()
        return {"deleted": bill_id}
    finally:
        conn.close()


@router.get("/{bill_id}/analysis")
def analyze_bill(bill_id: int):
    """Full deterministic analysis for the dashboard."""
    conn = get_db()
    try:
        bill = conn.execute("SELECT * FROM bills WHERE id = ?", (bill_id,)).fetchone()
        if not bill:
            raise _err("not_found", "That bill no longer exists.", 404)
        bill = dict(bill)
        tariff, fixed = tariff_for_bill(conn, bill)
        units = bill["units_kwh"] or 0
        breakdown = slab_breakdown(units, tariff, fixed)

        appliances = [dict(r) for r in conn.execute(
            "SELECT name, wattage, hours_per_day, quantity, place_type, is_custom FROM user_appliances")]
        actions = [dict(r) for r in conn.execute(
            "SELECT appliance, action, saving_fraction FROM saving_actions")]

        appl = appliance_breakdown(appliances, units)
        # Reconcile savings with the bill: apply the same scaling factor used for the
        # breakdown so an appliance's recommended saving can never exceed its plausible
        # share of the billed units.
        scale = appl["scaling_factor"] if appl["raw_estimated_total"] and appl["raw_estimated_total"] > 0 else 1.0
        scaled_appliances = [
            {**a, "hours_per_day": (a.get("hours_per_day") or 0) * scale} for a in appliances
        ] if scale != 1.0 else appliances

        recs = recommendations_for(units, tariff, fixed, scaled_appliances, actions)
        # Headline = best action per appliance (never double-count one appliance).
        best_per_appliance, seen = {}, set()
        for r in recs:
            if r["appliance"] not in seen:
                seen.add(r["appliance"])
                best_per_appliance[r["appliance"]] = r
        headline = {
            "rupees": round(sum(r["rupees_saved"] for r in best_per_appliance.values()), 2),
            "kwh": round(sum(r["kwh_saved"] for r in best_per_appliance.values()), 2),
            "co2": round(sum(r["co2_saved"] for r in best_per_appliance.values()), 2),
        }

        applied_actions = {r["action"] for r in conn.execute(
            "SELECT action FROM recommendations WHERE bill_id = ? AND applied = 1", (bill_id,))}

        # Persist recommendations for this bill (idempotent refresh).
        conn.execute("DELETE FROM recommendations WHERE bill_id = ?", (bill_id,))
        for r in recs:
            conn.execute(
                "INSERT INTO recommendations (bill_id, action, kwh_saved, rupees_saved, co2_saved, applied) "
                "VALUES (?,?,?,?,?,?)",
                (bill_id, r["action"], r["kwh_saved"], r["rupees_saved"], r["co2_saved"],
                 1 if r["action"] in applied_actions else 0))
        conn.commit()

        top = list(best_per_appliance.values())[:3] or recs[:3]
        return {
            "bill": bill,
            "emission_factor": EMISSION_FACTOR_KG_PER_KWH,
            "slab_analysis": breakdown,
            "headline": headline,
            "recommendations": recs[:8],
            "top_actions": top,
            "applied_actions": sorted(applied_actions),
            "appliance_breakdown": appl,
            "equivalents": co2_equivalents(headline["co2"]),
        }
    finally:
        conn.close()


@router.post("/{bill_id}/apply")
def apply_action(bill_id: int, body: ApplyIn):
    conn = get_db()
    try:
        conn.execute(
            "UPDATE recommendations SET applied = ? WHERE bill_id = ? AND action = ?",
            (1 if body.applied else 0, bill_id, body.action))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()
