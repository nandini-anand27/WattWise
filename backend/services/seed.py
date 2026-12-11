"""Seed data: appliance library (20+ Indian appliances), saving actions,
default domestic tariff, default appliance selection, and 12 months of
clearly-labelled sample bills (used only when the user clicks Load sample data
or for the demo user's first run of the dashboard's trend charts).

Sample bill rupee amounts are computed THROUGH the slab engine from their
units, so even demo data contains no fake numbers.
"""
import datetime

DEFAULT_UTILITY = "Default"

# BESCOM (Bangalore Electricity Supply Company) LT1 domestic tariff.
# Flat-rate structure: one effective per-unit rate, not telescopic slabs.
# Rate is derived from the bills shared: energy charges ÷ units ≈ ₹5.8/unit.
# Fixed charges: 1 kW = ₹150, 2 kW = ₹120 × 2 = ₹240/₹290, 3 kW = ₹120 × 3 = ₹360/₹460.
# We model BESCOM as a single open-ended slab at ₹5.8/unit with the most common
# fixed charge (₹290 for a 2 kW load; user can override in Settings).
BESCOM_UTILITY = "Bangalore Electricity Supply Company (BESCOM)"
BESCOM_TARIFF = [
    {"from_units": 0, "to_units": None, "rate": 5.80, "fixed_charge": 290},
]

# name, category, icon, wattage, typical hours/day, primary action, saving fraction
LIBRARY = [
    ("Air Conditioner (1.5 ton)", "cooling", "❄️", 1500, 6, "Set AC to 24°C instead of ~20°C", 0.18),
    ("Air Cooler", "cooling", "🌬️", 200, 8, "Run cooler on fan mode after midnight", 0.15),
    ("Ceiling Fan", "cooling", "🌀", 75, 12, "Switch off fans in empty rooms", 0.20),
    ("Table Fan", "cooling", "🌀", 55, 8, "Switch off fans in empty rooms", 0.20),
    ("Refrigerator", "kitchen", "🧊", 200, 24, "Replace old fridge with a 5-star BEE model", 0.30),
    ("Geyser / Water Heater", "bath", "🚿", 2000, 1, "Reduce geyser to one 10-minute cycle", 0.45),
    ("Washing Machine", "laundry", "🧺", 500, 1, "Wash full loads at 30°C", 0.25),
    ("Television", "entertainment", "📺", 120, 5, "Switch off TV & set-top box at the plug", 0.08),
    ("LED Bulbs", "lighting", "💡", 9, 6, "Dust bulbs and use task lighting", 0.05),
    ("Tube Light", "lighting", "🔦", 40, 6, "Swap tube lights for LED battens", 0.55),
    ("Laptop", "work", "💻", 65, 8, "Unplug chargers when idle", 0.03),
    ("Desktop PC", "work", "🖥️", 200, 6, "Enable sleep mode and power off monitors", 0.25),
    ("Phone Chargers", "work", "🔌", 5, 3, "Unplug chargers when idle", 0.03),
    ("Water Pump / Motor", "utility", "🚰", 750, 1, "Run the pump on a fixed full-tank schedule", 0.15),
    ("Induction Stove", "kitchen", "🍳", 1800, 1, "Batch-cook and always use lids", 0.10),
    ("Microwave", "kitchen", "🍲", 1200, 0.5, "Batch-cook and always use lids", 0.10),
    ("Mixer / Grinder", "kitchen", "🥣", 500, 0.5, "Grind in full batches", 0.10),
    ("Electric Iron", "laundry", "👔", 1000, 0.5, "Iron clothes in one weekly batch", 0.15),
    ("Water Purifier (RO)", "utility", "💧", 60, 24, "Turn the purifier off overnight", 0.10),
    ("Room Heater", "heating", "🔥", 1500, 4, "Use a 20°C thermostat and layer up", 0.25),
    ("Inverter / UPS", "utility", "🔋", 150, 24, "Skip inverter charging when power is stable", 0.20),
    ("Projector", "office", "📽️", 300, 4, "Power down projectors after class", 0.30),
    ("Lab / Office Equipment", "office", "🔬", 800, 5, "Power down lab gear at the end of day", 0.30),
]

# Extra actions beyond each appliance's primary one (appliance, action, fraction)
EXTRA_ACTIONS = [
    ("Air Conditioner (1.5 ton)", "Replace old AC with a 5-star BEE inverter AC", 0.28),
    ("Air Conditioner (1.5 ton)", "Clean AC filters every month", 0.05),
    ("Refrigerator", "Fix door seals; keep the fridge away from the wall", 0.08),
    ("Geyser / Water Heater", "Set the geyser thermostat to 50°C", 0.15),
    ("Inverter / UPS", "Replace old inverter with a sine-wave efficient model", 0.15),
    ("Room Heater", "Replace one heater hour with a hot-water bottle", 0.10),
]

# Progressive domestic tariff (Rs/unit) — editable in Settings.
DEFAULT_TARIFF = [
    {"from_units": 0, "to_units": 100, "rate": 4.50, "fixed_charge": 90},
    {"from_units": 100, "to_units": 200, "rate": 5.95, "fixed_charge": 90},
    {"from_units": 200, "to_units": 300, "rate": 7.20, "fixed_charge": 110},
    {"from_units": 300, "to_units": 500, "rate": 8.55, "fixed_charge": 110},
    {"from_units": 500, "to_units": None, "rate": 9.65, "fixed_charge": 110},
]

# Default appliance selection per place type (name -> (qty, hours/day))
PLACE_DEFAULTS = {
    "home": {
        "Air Conditioner (1.5 ton)": (1, 6),
        "Ceiling Fan": (3, 12),
        "Refrigerator": (1, 24),
        "Geyser / Water Heater": (1, 1),
        "Washing Machine": (1, 1),
        "Television": (1, 5),
        "LED Bulbs": (6, 6),
        "Tube Light": (2, 4),
        "Laptop": (1, 8),
        "Phone Chargers": (3, 3),
        "Mixer / Grinder": (1, 0.5),
        "Electric Iron": (1, 0.5),
        "Water Purifier (RO)": (1, 24),
    },
    "hostel": {
        "Ceiling Fan": (1, 14),
        "Table Fan": (1, 4),
        "Laptop": (1, 9),
        "Phone Chargers": (2, 3),
        "Tube Light": (2, 5),
        "LED Bulbs": (2, 4),
        "Water Purifier (RO)": (1, 24),
        "Geyser / Water Heater": (1, 0.5),
    },
    "campus": {
        "Air Conditioner (1.5 ton)": (6, 8),
        "Ceiling Fan": (30, 10),
        "Tube Light": (40, 6),
        "Projector": (4, 4),
        "Desktop PC": (30, 6),
        "Water Pump / Motor": (2, 2),
        "Lab / Office Equipment": (5, 5),
        "Refrigerator": (2, 24),
    },
}

# 12 realistic months (YYYY-MM, units) for sample data — a north-Indian
# household with a summer AC peak and a mild winter geyser bump.
SAMPLE_MONTHS = [
    ("2026-01", 312), ("2026-02", 298), ("2026-03", 331), ("2026-04", 389),
    ("2026-05", 452), ("2026-06", 486), ("2026-07", 471), ("2026-08", 428),
    ("2026-09", 376), ("2026-10", 344), ("2026-11", 322), ("2026-12", 335),
]


def _lib_row(conn, name):
    return conn.execute(
        "SELECT wattage, typical_hours FROM appliances_library WHERE name = ?", (name,)
    ).fetchone()


def seed_defaults(conn):
    """Idempotent seeding of library, actions, tariff, and default selection."""
    if conn.execute("SELECT COUNT(*) c FROM appliances_library").fetchone()["c"] == 0:
        conn.executemany(
            "INSERT INTO appliances_library (name, category, icon, wattage, typical_hours, action, saving_fraction) "
            "VALUES (?,?,?,?,?,?,?)", LIBRARY)
    if conn.execute("SELECT COUNT(*) c FROM saving_actions").fetchone()["c"] == 0:
        rows = [(name, action, frac) for (name, _c, _i, _w, _h, action, frac) in LIBRARY]
        rows += EXTRA_ACTIONS
        conn.executemany(
            "INSERT INTO saving_actions (appliance, action, saving_fraction) VALUES (?,?,?)", rows)
    if conn.execute("SELECT COUNT(*) c FROM tariffs WHERE utility = ?", (DEFAULT_UTILITY,)).fetchone()["c"] == 0:
        for row in DEFAULT_TARIFF:
            conn.execute(
                "INSERT INTO tariffs (utility, from_units, to_units, rate, fixed_charge) VALUES (?,?,?,?,?)",
                (DEFAULT_UTILITY, row["from_units"], row["to_units"], row["rate"], row["fixed_charge"]))
    # Seed the BESCOM flat-rate tariff if not already present.
    if conn.execute("SELECT COUNT(*) c FROM tariffs WHERE utility = ?", (BESCOM_UTILITY,)).fetchone()["c"] == 0:
        for row in BESCOM_TARIFF:
            conn.execute(
                "INSERT INTO tariffs (utility, from_units, to_units, rate, fixed_charge) VALUES (?,?,?,?,?)",
                (BESCOM_UTILITY, row["from_units"], row["to_units"], row["rate"], row["fixed_charge"]))
    if conn.execute("SELECT COUNT(*) c FROM user_appliances").fetchone()["c"] == 0:
        set_place_selection(conn, "home")


def set_place_selection(conn, place_type: str):
    """Replace the user's appliance selection with the defaults for a place type."""
    defaults = PLACE_DEFAULTS.get(place_type, PLACE_DEFAULTS["home"])
    conn.execute("DELETE FROM user_appliances")
    for name, (qty, hours) in defaults.items():
        lib = _lib_row(conn, name)
        if not lib:
            continue
        conn.execute(
            "INSERT INTO user_appliances (name, wattage, hours_per_day, quantity, place_type, is_custom) "
            "VALUES (?,?,?,?,?,0)",
            (name, lib["wattage"], hours, qty, place_type))


def seed_sample_bills(conn) -> int:
    """Insert 12 months of sample bills (skipping months already present).
    Amounts are computed through the slab engine from the units."""
    from services.slab_engine import slab_breakdown, normalize_tariff
    from db import now_iso

    existing = {r["billing_month"] for r in conn.execute(
        "SELECT billing_month FROM bills WHERE is_sample = 1")}
    tariff = normalize_tariff(DEFAULT_TARIFF)
    fixed = DEFAULT_TARIFF[0]["fixed_charge"]
    added = 0
    meter = 41200.0  # running meter reading across sample months
    for month, units in SAMPLE_MONTHS:
        if month in existing:
            continue
        br = slab_breakdown(units, tariff, fixed)
        prev_reading, meter = meter, meter + units
        conn.execute(
            "INSERT INTO bills (utility, consumer_name, billing_month, period_start, period_end, units_kwh, "
            "previous_reading, current_reading, amount_total, energy_charges, fixed_charges, taxes, "
            "sanctioned_load, image_path, raw_json, is_sample, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            ("Sample Power Corp Ltd", None, month, f"{month}-01", f"{month}-28", units,
             prev_reading, meter, br["total"], br["energy_charges"], fixed,
             round(br["total"] * 0.05, 2), 5.0, None,
             '{"source":"sample-seed"}', 1, now_iso()))
        bill_id = conn.execute("SELECT last_insert_rowid() id").fetchone()["id"]
        for s in br["slabs"]:
            conn.execute(
                "INSERT INTO bill_slabs (bill_id, from_units, to_units, units_charged, rate, amount) "
                "VALUES (?,?,?,?,?,?)",
                (bill_id, s["from_units"], s["to_units"], s["units_charged"], s["rate"], s["amount"]))
        added += 1
    conn.commit()
    return added


def clear_sample_bills(conn) -> int:
    cur = conn.execute("SELECT COUNT(*) c FROM bills WHERE is_sample = 1").fetchone()["c"]
    conn.execute("DELETE FROM bill_slabs WHERE bill_id IN (SELECT id FROM bills WHERE is_sample = 1)")
    conn.execute("DELETE FROM recommendations WHERE bill_id IN (SELECT id FROM bills WHERE is_sample = 1)")
    conn.execute("DELETE FROM bills WHERE is_sample = 1")
    conn.commit()
    return cur
