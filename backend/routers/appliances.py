"""Appliance routes: library + "What do you have?" checklist selection."""
from fastapi import APIRouter
from pydantic import BaseModel
from typing import List, Optional

from db import get_db
from services.seed import set_place_selection, PLACE_DEFAULTS

router = APIRouter(prefix="/api/appliances", tags=["appliances"])


class ApplianceIn(BaseModel):
    name: str
    wattage: float
    hours_per_day: float
    quantity: int = 1
    is_custom: bool = False


class SelectionIn(BaseModel):
    place_type: Optional[str] = None      # home | hostel | campus
    items: Optional[List[ApplianceIn]] = None
    preset_only: bool = False             # apply the place-type defaults, ignore items


@router.get("")
def get_appliances():
    conn = get_db()
    try:
        library = [dict(r) for r in conn.execute(
            "SELECT id, name, category, icon, wattage, typical_hours FROM appliances_library "
            "ORDER BY category, name")]
        user = [dict(r) for r in conn.execute(
            "SELECT name, wattage, hours_per_day, quantity, place_type, is_custom FROM user_appliances")]
        place = user[0]["place_type"] if user else "home"
        actions = [dict(r) for r in conn.execute(
            "SELECT appliance, action, saving_fraction FROM saving_actions")]
        return {"library": library, "user": user, "place_type": place,
                "place_defaults": PLACE_DEFAULTS, "actions": actions}
    finally:
        conn.close()


@router.post("")
def save_selection(body: SelectionIn):
    """Persist the checklist selection (and place type) into user_appliances."""
    conn = get_db()
    try:
        place = body.place_type or "home"
        if body.preset_only or not body.items:
            set_place_selection(conn, place)
            return {"saved": True, "place_type": place, "preset": True}
        conn.execute("DELETE FROM user_appliances")
        for it in body.items:
            exists = conn.execute(
                "SELECT 1 FROM appliances_library WHERE name = ?", (it.name,)).fetchone()
            if not exists:
                conn.execute(
                    "INSERT INTO appliances_library (name, category, icon, wattage, typical_hours, action, saving_fraction) "
                    "VALUES (?,?,?,?,?,?,?)",
                    (it.name, "custom", "🧩", it.wattage, it.hours_per_day, "Reduce running hours of this appliance", 0.10))
            conn.execute(
                "INSERT INTO user_appliances (name, wattage, hours_per_day, quantity, place_type, is_custom) "
                "VALUES (?,?,?,?,?,?)",
                (it.name, it.wattage, it.hours_per_day, max(1, it.quantity), place, 1 if it.is_custom else 0))
        conn.commit()
        return {"saved": True, "place_type": place, "count": len(body.items)}
    finally:
        conn.close()
