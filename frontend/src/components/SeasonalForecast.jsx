import React, { useEffect, useState } from 'react'
import { api } from '../api.js'

const SEASON_ICON = { summer: '☀️', monsoon: '🌧️', winter: '🧥', spring: '🌸', 'post-monsoon': '🍂', mild: '🌤️' }

export default function SeasonalForecast({ billId }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    if (!billId) return
    api.forecast(billId).then(setData).catch(() => {})
  }, [billId])
  if (!data) return null

  return (
    <div className="card p-5 animate-fadeUp">
      <h3 className="font-display font-bold text-slate-800 dark:text-slate-100 mb-3 flex items-center gap-2">
        <span aria-hidden="true">🗓️</span> Seasonal forecast
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-slate-50/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 p-4">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xl" aria-hidden="true">{SEASON_ICON[data.current_season] || '⚡'}</span>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 capitalize">This month · {data.current_season}</span>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-200">{data.current_hint}</p>
        </div>
        <div className="rounded-2xl bg-eco-50/80 dark:bg-eco-400/8 border border-eco-200/60 dark:border-eco-400/20 p-4">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xl" aria-hidden="true">{SEASON_ICON[data.next_season] || '🔮'}</span>
            <span className="text-xs font-bold uppercase tracking-wider text-eco-600 dark:text-eco-400 capitalize">Next month {data.next_month} · {data.next_season}</span>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-200">{data.next_hint}</p>
        </div>
      </div>
    </div>
  )
}
