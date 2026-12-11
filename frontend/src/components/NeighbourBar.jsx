import React, { useEffect, useState } from 'react'
import { api } from '../api.js'

export default function NeighbourBar({ billId }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    if (!billId) return
    api.neighbours(billId).then(setData).catch(() => {})
  }, [billId])
  if (!data) return null

  const { your_units, peer_avg, peer_low, peer_high, peer_label, pct_vs_avg, above_avg, message } = data
  // Position marker: clamp to 5–95%
  const range = peer_high - peer_low || 1
  const pct = Math.max(5, Math.min(95, ((your_units - peer_low) / range) * 100))
  const avgPct = Math.max(5, Math.min(95, ((peer_avg - peer_low) / range) * 100))

  return (
    <div className="card p-5 animate-fadeUp">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="font-display font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <span aria-hidden="true">🏘️</span> Neighbour comparison
        </h3>
        <span className={`chip font-bold ${above_avg ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' : 'bg-eco-100 text-eco-800 dark:bg-eco-400/15 dark:text-eco-200'}`}>
          {above_avg ? '▲' : '▼'} {Math.abs(pct_vs_avg)}% vs avg
        </span>
      </div>
      {/* Bar */}
      <div className="relative h-8 rounded-full bg-slate-200/70 dark:bg-white/10 overflow-visible mb-2">
        {/* Average marker */}
        <div className="absolute top-0 bottom-0 w-0.5 bg-eco-500/60" style={{ left: `${avgPct}%` }}>
          <span className="absolute -top-5 -translate-x-1/2 text-[9px] font-bold text-eco-600 dark:text-eco-300 whitespace-nowrap">avg {peer_avg}u</span>
        </div>
        {/* Fill */}
        <div className="h-full rounded-full transition-all duration-1000"
          style={{ width: `${pct}%`, background: above_avg ? 'linear-gradient(90deg,#22c58a,#f59e0b,#ef4444)' : 'linear-gradient(90deg,#22c58a,#14b8a6)' }} />
        {/* You marker */}
        <div className="absolute top-1/2 -translate-y-1/2 h-5 w-5 rounded-full border-2 border-white dark:border-slate-800 shadow-md bg-eco-600"
          style={{ left: `calc(${pct}% - 10px)` }}>
          <span className="absolute -bottom-5 -translate-x-1/2 left-1/2 text-[9px] font-extrabold text-eco-700 dark:text-eco-300 whitespace-nowrap">you</span>
        </div>
      </div>
      <div className="flex justify-between text-[10px] text-slate-400 mt-5 mb-2">
        <span>{peer_low} units</span><span>{peer_label}</span><span>{peer_high} units</span>
      </div>
      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{message}</p>
    </div>
  )
}
