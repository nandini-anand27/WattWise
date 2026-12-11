"""Tariff routes: view and edit the slab table used by the slab engine."""
from fastapi import APIRouter
from pydantic import BaseModel
from typing import List, Optional

from db import get_db
from services.seed import DEFAULT_UTILITY
from services.tariffs import upsert_utility_tariff

router = APIRouter(prefix="/api/tariffs", tags=["tariffs"])


class TariffRow(BaseModel):
    from_units: float
    to_units: Optional[float] = None
    rate: float
    fixed_charge: Optional[float] = 0


class TariffPut(BaseModel):
    utility: str = DEFAULT_UTILITY
    rows: List[TariffRow]


@router.get("")
def get_tariffs():
    conn = get_db()
    try:
        rows = [dict(r) for r in conn.execute(
            "SELECT utility, from_units, to_units, rate, fixed_charge FROM tariffs "
            "ORDER BY utility, from_units")]
        grouped = {}
        for r in rows:
            grouped.setdefault(r["utility"], []).append(r)
        return {"utilities": grouped, "default_utility": DEFAULT_UTILITY}
    finally:
        conn.close()


def put_tariff_payload(payload: TariffPut):
    conn = get_db()
    try:
        rows = [r.dict() for r in payload.rows]
        upsert_utility_tariff(conn, payload.utility, rows, rows[0].get("fixed_charge") if rows else 0)
        conn.commit()
        return {"utility": payload.utility, "rows": len(rows)}
    finally:
        conn.close()


@router.put("")
def put_tariffs(payload: TariffPut):
    return put_tariff_payload(payload)
