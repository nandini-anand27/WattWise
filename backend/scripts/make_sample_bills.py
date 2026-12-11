"""Render synthetic sample bill images for offline testing of the vision flow.

Usage (from backend/):  venv/Scripts/python scripts/make_sample_bills.py
Outputs two PNGs into ../sample_bills/ that look like typical Indian state
board bills (headline fields + telescopic slab table) so the Groq extraction
path can be exercised end-to-end without real personal documents.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from PIL import Image, ImageDraw, ImageFont

OUT_DIR = os.path.normpath(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), os.pardir, "sample_bills"))
os.makedirs(OUT_DIR, exist_ok=True)

W, H = 900, 1350
FONT_TITLE = ImageFont.truetype("arial.ttf", 44) if os.name == "nt" else ImageFont.load_default()
FONT_H = ImageFont.truetype("arialbd.ttf", 26) if os.name == "nt" else ImageFont.load_default()
FONT_B = ImageFont.truetype("arial.ttf", 24) if os.name == "nt" else ImageFont.load_default()
FONT_S = ImageFont.truetype("arial.ttf", 20) if os.name == "nt" else ImageFont.load_default()


def render(bill, path):
    img = Image.new("RGB", (W, H), "white")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 110], fill=(16, 96, 74))
    d.text((30, 28), bill["board"], fill="white", font=FONT_TITLE)
    y = 140
    d.text((30, y), "ELECTRICITY BILL — DOMESTIC", fill="black", font=FONT_H); y += 55
    for label, value in bill["fields"]:
        d.text((30, y), f"{label}", fill="#333", font=FONT_B)
        d.text((430, y), f"{value}", fill="black", font=FONT_B)
        y += 44
    y += 20
    d.text((30, y), "TARIFF SLAB RATES APPLIED (TELESCOPIC)", fill="black", font=FONT_H); y += 44
    for frm, to, rate in bill["slabs"]:
        rng = f"{frm} - {to} units" if to else f"{frm} units and above"
        d.text((30, y), rng, fill="#333", font=FONT_B)
        d.text((520, y), f"Rs {rate:.2f} / unit", fill="black", font=FONT_B)
        y += 40
    y += 20
    d.line([(30, y), (W - 30, y)], fill="#16a06d", width=3); y += 25
    for label, value in bill["totals"]:
        d.text((30, y), label, fill="#333", font=FONT_B)
        d.text((560, y), value, fill="black", font=FONT_B)
        y += 44
    d.rectangle([0, H - 70, W, H], fill=(16, 96, 74))
    d.text((30, H - 58), "WattWise synthetic demo bill — not a real document", fill="white", font=FONT_S)
    img.save(path)
    print("wrote", path)


BILL1 = {
    "board": "Sample Power Corp Ltd",
    "fields": [
        ("Consumer Name:", "Ravi Kumar"),
        ("Consumer No.:", "4188-2276-01"),
        ("Billing Month:", "2026-03"),
        ("Billing Period:", "2026-03-01 to 2026-03-28"),
        ("Previous Reading (kWh):", "43912"),
        ("Current Reading (kWh):", "44173"),
        ("Units Consumed (kWh):", "261"),
        ("Sanctioned Load (kW):", "5"),
    ],
    "slabs": [(0, 100, 4.50), (100, 200, 5.95), (200, 300, 7.20), (300, 500, 8.55), (500, None, 9.65)],
    "totals": [
        ("Energy Charges:", "Rs 1494.80"),
        ("Fixed Charges:", "Rs 110.00"),
        ("Taxes & Duties:", "Rs 80.24"),
        ("TOTAL AMOUNT PAYABLE:", "Rs 1685.04"),
    ],
}

BILL2 = {
    "board": "Sample Power Corp Ltd",
    "fields": [
        ("Consumer Name:", "Meera Nair"),
        ("Consumer No.:", "5102-7743-08"),
        ("Billing Month:", "2026-06"),
        ("Billing Period:", "2026-06-01 to 2026-06-28"),
        ("Previous Reading (kWh):", "61220"),
        ("Current Reading (kWh):", "61706"),
        ("Units Consumed (kWh):", "486"),
        ("Sanctioned Load (kW):", "5"),
    ],
    "slabs": [(0, 100, 4.50), (100, 200, 5.95), (200, 300, 7.20), (300, 500, 8.55), (500, None, 9.65)],
    "totals": [
        ("Energy Charges:", "Rs 3234.30"),
        ("Fixed Charges:", "Rs 110.00"),
        ("Taxes & Duties:", "Rs 167.22"),
        ("TOTAL AMOUNT PAYABLE:", "Rs 3511.52"),
    ],
}

if __name__ == "__main__":
    render(BILL1, os.path.join(OUT_DIR, "sample_bill_march.png"))
    render(BILL2, os.path.join(OUT_DIR, "sample_bill_june.png"))
