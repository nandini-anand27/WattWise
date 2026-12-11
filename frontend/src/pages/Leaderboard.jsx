import React, { useState } from 'react'
import { api, fmt } from '../api.js'
import { Banner, Section, Spinner } from '../components/ui.jsx'

const DEFAULT_ROOMS = [
  { name: 'Room 101', units: 95, prev_units: 120 },
  { name: 'Room 102', units: 112, prev_units: 108 },
  { name: 'Room 203', units: 78, prev_units: 115 },
  { name: 'Room 204', units: 134, prev_units: 134 },
  { name: 'Room 305', units: 88, prev_units: 140 },
]

export default function LeaderboardPage() {
  const [rooms, setRooms] = useState(DEFAULT_ROOMS)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const run = async () => {
    setLoading(true); setError(null)
    try { setResult(await api.leaderboard(rooms)) } catch (e) { setError(e.message) } finally { setLoading(false) }
  }

  const setRoom = (i, field, val) => setRooms(r => r.map((room, j) => j === i ? { ...room, [field]: val === '' ? undefined : Number(val) || val } : room))
  const addRoom = () => setRooms(r => [...r, { name: `Room ${r.length + 101}`, units: 100, prev_units: 100 }])
  const removeRoom = (i) => setRooms(r => r.filter((_, j) => j !== i))

  return (
    <div className="space-y-10 stagger">
      <Section title="🏆 Hostel / campus leaderboard"
        hint="Enter each room's this-month and last-month units. The most improved room wins.">
        <div className="card p-5 space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[500px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-400">
                  <th className="p-2">Room / name</th>
                  <th className="p-2">This month (units)</th>
                  <th className="p-2">Last month (units)</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {rooms.map((r, i) => (
                  <tr key={i} className="border-t border-slate-200/70 dark:border-white/10">
                    <td className="p-1"><input className="input !py-1" value={r.name} onChange={e => setRoom(i, 'name', e.target.value)} /></td>
                    <td className="p-1"><input className="input !py-1 !w-28" type="number" min={0} value={r.units} onChange={e => setRoom(i, 'units', e.target.value)} /></td>
                    <td className="p-1"><input className="input !py-1 !w-28" type="number" min={0} value={r.prev_units ?? ''} placeholder="optional" onChange={e => setRoom(i, 'prev_units', e.target.value)} /></td>
                    <td className="p-1"><button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => removeRoom(i)}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={addRoom}>+ Add room</button>
            <button className="btn-primary" onClick={run} disabled={loading}>{loading && <Spinner />} Generate leaderboard</button>
          </div>
          {error && <Banner kind="error">{error}</Banner>}
        </div>
      </Section>

      {result && (
        <Section title="Results" hint="Ranked by biggest reduction in units vs last month.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {result.rooms.map((r) => (
              <div key={r.name} className={`card p-5 animate-fadeUp ${r.rank <= 3 ? 'ring-2 ring-eco-500/60' : ''}`}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-3xl" aria-hidden="true">{r.medal}</span>
                  <span className="chip bg-eco-100 text-eco-800 dark:bg-eco-400/15 dark:text-eco-200 font-bold">{r.units} kWh</span>
                </div>
                <div className="font-display text-lg font-bold text-slate-900 dark:text-white">{r.name}</div>
                {r.reduction != null && (
                  <div className={`mt-1 text-sm font-semibold ${r.reduction > 0 ? 'text-eco-600 dark:text-eco-300' : 'text-rose-500'}`}>
                    {r.reduction > 0 ? `↓ ${r.reduction} units (${r.reduction_pct}% less)` : r.reduction < 0 ? `↑ ${Math.abs(r.reduction)} units (${Math.abs(r.reduction_pct)}% more)` : 'No change'}
                  </div>
                )}
                <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {fmt.kg(r.co2_kg)} CO₂ this month
                </div>
                {r.rank === 1 && r.reduction > 0 && (
                  <div className="mt-3 rounded-xl bg-eco-50 dark:bg-eco-400/10 px-3 py-2 text-xs font-semibold text-eco-700 dark:text-eco-300">
                    🏆 Most improved — well done!
                  </div>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  )
}
