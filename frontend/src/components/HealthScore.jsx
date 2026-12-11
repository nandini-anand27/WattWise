import React, { useEffect, useState } from 'react'
import { api } from '../api.js'

const COLOR = { eco: '#22c58a', amber: '#f59e0b', orange: '#f97316', red: '#ef4444' }
const BG    = { eco: 'from-eco-500 to-tealx-500', amber: 'from-amber-400 to-orange-400', orange: 'from-orange-500 to-red-400', red: 'from-red-500 to-rose-500' }
const LABEL = { A: 'Excellent', B: 'Good', C: 'Needs attention', D: 'High usage' }

export default function HealthScore({ billId }) {
  const [data, setData] = useState(null)

  useEffect(() => {
    if (!billId) return
    api.billScore(billId).then(setData).catch(() => {})
  }, [billId])

  if (!data || data.score == null) return null

  const { score, grade, color, reasons } = data
  const r = 44, circ = 2 * Math.PI * r
  const dash = circ * (score / 100)

  return (
    <div className="card p-5 flex flex-col gap-4 animate-fadeUp">
      <h3 className="font-display font-bold text-slate-800 dark:text-slate-100">Bill health score</h3>
      <div className="flex items-center gap-6">
        {/* Circular gauge */}
        <div className="relative shrink-0">
          <svg width="104" height="104" viewBox="0 0 104 104" aria-label={`Score ${score} out of 100`}>
            <circle cx="52" cy="52" r={r} fill="none" stroke="currentColor" strokeWidth="10" className="text-slate-200 dark:text-white/10" />
            <circle cx="52" cy="52" r={r} fill="none" stroke={COLOR[color]} strokeWidth="10"
              strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
              transform="rotate(-90 52 52)"
              style={{ transition: 'stroke-dasharray 1.2s cubic-bezier(.2,.7,.3,1)' }} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className={`font-display text-3xl font-extrabold bg-gradient-to-br ${BG[color]} bg-clip-text text-transparent`}>{grade}</span>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{score}/100</span>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className={`font-display text-lg font-extrabold bg-gradient-to-r ${BG[color]} bg-clip-text text-transparent`}>
            {LABEL[grade]}
          </div>
          {reasons.map((r, i) => (
            <p key={i} className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{r}</p>
          ))}
        </div>
      </div>
    </div>
  )
}
