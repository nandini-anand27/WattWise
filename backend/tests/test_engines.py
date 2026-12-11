"""Unit tests for the slab engine and savings calculations.

Run from backend/:  python -m unittest discover -s tests -v
Covers three example bills: light usage inside slab 1, mid usage crossing
slabs 2-3, and heavy summer usage reaching the top slab.
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.slab_engine import (
    energy_cost, cost, slab_breakdown, saving_rupees, normalize_tariff)
from services.savings_engine import (
    appliance_monthly_kwh, appliance_breakdown, recommendations_for, co2_equivalents)
from services.seed import DEFAULT_TARIFF

TARIFF = DEFAULT_TARIFF


class SlabEngineTests(unittest.TestCase):
    def test_bill1_light_usage_single_slab(self):
        # 80 units: all inside the first slab at Rs 4.50.
        br = slab_breakdown(80, TARIFF, fixed_charge=90)
        self.assertEqual(br["slabs"][0]["units_charged"], 80)
        self.assertEqual(br["energy_charges"], 360.0)  # 80 * 4.50
        self.assertEqual(br["total"], 450.0)           # + fixed 90
        self.assertEqual(br["marginal_rate"], 4.50)
        self.assertEqual(br["next_threshold"], 100)
        self.assertEqual(br["units_to_next_slab"], 20)
        self.assertEqual(br["extra_rupees_per_unit_on_crossing"], round(5.95 - 4.50, 2))

    def test_bill2_mid_usage_crosses_slabs(self):
        # 260 units: 100 @4.50 + 100 @5.95 + 60 @7.20 = 450+595+432 = 1477.
        br = slab_breakdown(260, TARIFF, fixed_charge=110)
        charged = [s for s in br["slabs"] if s["units_charged"] > 0]
        self.assertEqual([s["units_charged"] for s in charged], [100, 100, 60])
        self.assertEqual(br["energy_charges"], 1477.0)
        self.assertEqual(br["marginal_rate"], 7.20)
        self.assertEqual(br["next_threshold"], 300)
        self.assertAlmostEqual(br["avg_rate_per_unit"], 1477 / 260, places=3)

    def test_bill3_summer_peak_reaches_top_slab(self):
        # 620 units: 100@4.5 + 100@5.95 + 100@7.2 + 200@8.55 + 120@9.65 = 4633.
        br = slab_breakdown(620, TARIFF, fixed_charge=110)
        self.assertEqual(br["energy_charges"], 4633.0)
        self.assertEqual(br["marginal_rate"], 9.65)
        self.assertIsNone(br["next_threshold"])  # already in the open-ended slab
        self.assertEqual(cost(620, TARIFF, 110), round(4633 + 110, 2))

    def test_progressive_savings_reduce_from_top_slab_first(self):
        # Saving 20 units off a 320-unit bill must save at the 7.20/8.55 rates,
        # never at the cheap first-slab rate.
        saved = saving_rupees(320, 20, TARIFF, fixed_charge=110)
        self.assertEqual(saved, round((cost(320, TARIFF, 110) - cost(300, TARIFF, 110)), 2))
        self.assertGreater(saved, 20 * 4.50)   # strictly better than slab-1 rate

    def test_overflow_beyond_defined_slabs_bills_at_top_rate(self):
        t = [{"from_units": 0, "to_units": 50, "rate": 5.0}]
        self.assertEqual(energy_cost(70, t), round(50 * 5 + 20 * 5, 2))


class SavingsEngineTests(unittest.TestCase):
    def test_appliance_kwh_formula(self):
        # 1500 W x 6 h x 30 days x 1 / 1000 = 270 kWh/month.
        self.assertEqual(appliance_monthly_kwh(1500, 6, 1), 270.0)

    def test_breakdown_scales_to_billed_units(self):
        appliances = [
            {"name": "AC", "wattage": 1500, "hours_per_day": 6, "quantity": 1},   # 270
            {"name": "Fan", "wattage": 75, "hours_per_day": 12, "quantity": 2},  # 54
        ]
        out = appliance_breakdown(appliances, 324)
        self.assertAlmostEqual(sum(i["scaled_kwh"] for i in out["items"]), 324.0, places=1)
        self.assertAlmostEqual(out["scaling_factor"], 1.0, places=2)
        self.assertFalse(out["estimate_off_target"])

    def test_breakdown_flags_off_target_estimate(self):
        appliances = [{"name": "Bulb", "wattage": 9, "hours_per_day": 4, "quantity": 2}]  # ~2 kWh
        out = appliance_breakdown(appliances, 300)
        self.assertTrue(out["estimate_off_target"])

    def test_recommendations_only_for_owned_appliances_and_rank_by_rupees(self):
        appliances = [
            {"name": "AC", "wattage": 1500, "hours_per_day": 6, "quantity": 1},
            {"name": "Fan", "wattage": 75, "hours_per_day": 12, "quantity": 2},
        ]
        actions = [
            {"appliance": "AC", "action": "Set AC to 24C", "saving_fraction": 0.18},
            {"appliance": "Geyser", "action": "Cut geyser time", "saving_fraction": 0.45},
            {"appliance": "Fan", "action": "Fans off in empty rooms", "saving_fraction": 0.20},
        ]
        recs = recommendations_for(460, TARIFF, 110, appliances, actions)
        names = {r["appliance"] for r in recs}
        self.assertEqual(names, {"AC", "Fan"})  # geyser not owned -> never recommended
        self.assertEqual(recs[0]["appliance"], "AC")  # biggest rupee saving first
        for r in recs:
            self.assertGreater(r["rupees_saved"], 0)
            self.assertAlmostEqual(r["co2_saved"], round(r["kwh_saved"] * 0.82, 2), places=2)

    def test_co2_equivalents(self):
        eq = co2_equivalents(10.0)
        self.assertEqual(eq["trees_per_year"], round(10 * 12 / 21, 1))
        self.assertEqual(eq["km_not_driven_per_year"], round(10 * 12 / 0.171, 0))


if __name__ == "__main__":
    unittest.main()
