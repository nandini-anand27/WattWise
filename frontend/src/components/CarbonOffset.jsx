import React, { useEffect, useState } from 'react'
import { api, fmt } from '../api.js'

export default function CarbonOffset({ co2KgPerMonth }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    if (!co2KgPerMonth || co2KgPerMonth <= 0) return
    // Monthly saving projected over a year for a meaningful offset cost
    api.carbonOffset(co2KgPerMonth * 12).then(setData).catch(() => {})
  }, [co2KgPerMonth])
  if (!data || !data.offset_cost_rs) return null

  return (
    <div className="rounded-2xl border border-eco-300/50 dark:border-eco-400/20 bg-eco-50/70 dark:bg-eco-400/5 p-4 flex items-center gap-4 animate-fadeUp">
      <span className="text-3xl" aria-hidden="true">🌱</span>
      <div>
        <p className="font-display font-bold text-eco-800 dark:text-eco-200">
          Offset your yearly saving for {fmt.rsExact(data.offset_cost_rs)}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {data.co2_tonnes.toFixed(3)} tonnes CO₂ at ₹{data.price_per_tonne_rs.toLocaleString('en-IN')}/tonne (India voluntary carbon market, mid-2026).
        </p>
      </div>
    </div>
  )
}
