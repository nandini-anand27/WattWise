"""End-to-end smoke test against a running backend (http://localhost:8000).

Exercises every API route with real payloads, including the graceful
no-API-key / bad-image upload paths. Run from backend/:

    venv/Scripts/python scripts/smoke_test.py
"""
import io
import json
import os
import sys

import requests

BASE = os.environ.get("WATTWISE_URL", "http://localhost:8000")
ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), os.pardir, os.pardir))
SAMPLE = os.path.join(ROOT, "sample_bills", "sample_bill_march.png")

failures = []


def check(name, cond, extra=""):
    status = "PASS" if cond else "FAIL"
    print(f"[{status}] {name} {extra}")
    if not cond:
        failures.append(name)


r = requests.get(f"{BASE}/api/health", timeout=10)
check("health", r.status_code == 200 and r.json().get("ok") is True)

r = requests.get(f"{BASE}/api/tariffs", timeout=10)
check("GET /api/tariffs", r.status_code == 200 and "Default" in r.json()["utilities"])

r = requests.put(f"{BASE}/api/tariffs", timeout=10, json={
    "utility": "Smoke Utility",
    "rows": [
        {"from_units": 0, "to_units": 100, "rate": 4.5, "fixed_charge": 90},
        {"from_units": 100, "to_units": 200, "rate": 6.0, "fixed_charge": 90},
        {"from_units": 200, "to_units": None, "rate": 7.5, "fixed_charge": 90},
    ]})
check("PUT /api/tariffs", r.status_code == 200 and r.json()["rows"] == 3)

r = requests.get(f"{BASE}/api/appliances", timeout=10)
appl = r.json()
check("GET /api/appliances", r.status_code == 200 and len(appl["library"]) >= 20 and appl["user"])

r = requests.post(f"{BASE}/api/appliances", timeout=10, json={
    "place_type": "hostel",
    "items": [
        {"name": "Ceiling Fan", "wattage": 75, "hours_per_day": 14, "quantity": 1},
        {"name": "Laptop", "wattage": 65, "hours_per_day": 9, "quantity": 1},
        {"name": "Study Lamp (custom)", "wattage": 40, "hours_per_day": 4, "quantity": 2, "is_custom": True},
    ]})
check("POST /api/appliances (hostel + custom)", r.status_code == 200 and r.json()["count"] == 3)
r = requests.get(f"{BASE}/api/appliances", timeout=10)
check("custom appliance persisted into library",
      any("Study Lamp" in l["name"] for l in r.json()["library"]))

# Restore the seeded home selection so later checks match the demo defaults.
r = requests.post(f"{BASE}/api/appliances", timeout=10, json={"place_type": "home", "preset_only": True})
check("POST /api/appliances preset restore", r.status_code == 200 and r.json().get("preset"))

# Save a real-flow bill (mirrors the reviewed extraction of sample_bill_march.png).
bill_payload = {
    "utility": "Sample Power Corp Ltd", "billing_month": "2026-03",
    "period_start": "2026-03-01", "period_end": "2026-03-28",
    "units_kwh": 261, "previous_reading": 43912, "current_reading": 44173,
    "amount_total": None, "energy_charges": None, "fixed_charges": 110,
    "taxes": 80.24, "sanctioned_load": 5,
    "slabs": [
        {"from_units": 0, "to_units": 100, "rate": 4.50},
        {"from_units": 100, "to_units": 200, "rate": 5.95},
        {"from_units": 200, "to_units": 300, "rate": 7.20},
        {"from_units": 300, "to_units": 500, "rate": 8.55},
        {"from_units": 500, "to_units": None, "rate": 9.65},
    ],
}
r = requests.post(f"{BASE}/api/bills", timeout=10, json=bill_payload)
check("POST /api/bills", r.status_code == 200 and r.json().get("id"))
bill_id = r.json()["id"]

r = requests.get(f"{BASE}/api/bills/{bill_id}/analysis", timeout=10)
a = r.json()
sa = a["slab_analysis"]
# 261 units => 100*4.5 + 100*5.95 + 61*7.2 = 1484.2 energy; +110 fixed = 1594.2
check("analysis slab math (energy)", abs(sa["energy_charges"] - 1484.2) < 0.01, str(sa["energy_charges"]))
check("analysis slab math (total incl. fixed)", abs(sa["total"] - 1594.2) < 0.01, str(sa["total"]))
check("analysis headline present", a["headline"]["rupees"] > 0 and a["headline"]["co2"] > 0, str(a["headline"]))
check("analysis marginal/next slab", sa["marginal_rate"] == 7.2 and sa["next_threshold"] == 300
      and sa["units_to_next_slab"] == 39)
check("donut reconciles to billed units",
      abs(sum(i["scaled_kwh"] for i in a["appliance_breakdown"]["items"]) - 261) < 0.5)
check("top actions <= 3 and priced", len(a["top_actions"]) <= 3 and all(
    t["rupees_saved"] > 0 and t["kwh_saved"] > 0 and t["co2_saved"] > 0 for t in a["top_actions"]))
check("headline is a plausible share of the bill",
      a["headline"]["rupees"] < sa["total"], f"headline={a['headline']['rupees']} total={sa['total']}")
check("tariff upserted from bill slabs",
      "Sample Power Corp Ltd" in requests.get(f"{BASE}/api/tariffs", timeout=10).json()["utilities"])

r = requests.post(f"{BASE}/api/simulate", timeout=10, json={
    "bill_id": bill_id, "units": 261, "utility": "Sample Power Corp Ltd",
    "before": [{"name": "AC", "wattage": 1500, "hours_per_day": 6, "quantity": 1}],
    "after": [{"name": "AC", "wattage": 1500, "hours_per_day": 3, "quantity": 1}]})
s = r.json()
check("POST /api/simulate reduces cost",
      r.status_code == 200 and s["delta_units"] == -135 and s["cost_after"] < s["cost_before"], str(s.get("cost_delta")))

r = requests.get(f"{BASE}/api/insights", timeout=10)
ins = r.json() if r.status_code == 200 else {}
check("GET /api/insights", r.status_code == 200 and len(ins.get("series", [])) >= 12)
check("insights peak/jump/prediction", all(ins.get(k) for k in ("peak", "biggest_jump", "prediction")))

r = requests.post(f"{BASE}/api/bills/{bill_id}/apply", timeout=10,
                  json={"action": a["top_actions"][0]["action"], "applied": True})
check("POST /api/bills/{id}/apply", r.status_code == 200 and r.json()["ok"] is True)

# Upload paths: bad extension must 400; PNG without an API key must 503 with a friendly code.
r = requests.post(f"{BASE}/api/bills/upload", timeout=30,
                  files={"file": ("note.txt", io.BytesIO(b"hello" * 500), "text/plain")})
check("upload rejects non-image (400)", r.status_code == 400 and "JPG" in r.json()["detail"]["message"])
if os.path.exists(SAMPLE):
    with open(SAMPLE, "rb") as f:
        r = requests.post(f"{BASE}/api/bills/upload", timeout=90,
                          files={"file": ("sample_bill_march.png", f, "image/png")})
    body = r.json()
    if r.status_code == 200:
        d = body
        check("upload+groq extraction returns draft",
              isinstance(d.get("slabs"), list) and d.get("extraction_model"))
    else:
        code = body.get("detail", {}).get("code")
        check("upload without key degrades gracefully (503/no_api_key)", r.status_code == 503 and code == "no_api_key",
              str(body)[:120])
else:
    print("[SKIP] sample bill PNG missing")

r = requests.delete(f"{BASE}/api/bills/{bill_id}", timeout=10)
check("DELETE /api/bills/{id}", r.status_code == 200)

print("\n" + ("ALL SMOKE CHECKS PASSED" if not failures else f"FAILURES: {failures}"))
sys.exit(1 if failures else 0)
