import React, { useEffect, useState } from 'react'
import { api, fmt } from '../api.js'
import { Banner, Section, Skeleton, Spinner } from '../components/ui.jsx'

export default function SettingsPage() {
  const [tariffs, setTariffs] = useState(null)
  const [utility, setUtility] = useState('Default')
  const [rows, setRows] = useState([])
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => { (async () => {
    try {
      const t = await api.getTariffs()
      setTariffs(t)
      const u = t.utilities[t.default_utility] ? t.default_utility : Object.keys(t.utilities)[0]
      setUtility(u)
      setRows(normalize(t.utilities[u] || []))
    } catch (e) { setError(e.message) }
  })() }, [])

  const pickUtility = (u) => {
    setUtility(u)
    setRows(normalize(tariffs.utilities[u] || []))
  }

  const setCell = (i, k, v) => setRows((r) => {
    const next = [...r]
    next[i] = { ...next[i], [k]: v === '' ? null : Number(v) }
    return next
  })

  const save = async () => {
    setSaving(true); setError(null); setMsg(null)
    try {
      await api.putTariffs({ utility, rows: rows.map((r) => ({ ...r, fixed_charge: r.fixed_charge ?? rows[0]?.fixed_charge ?? 0 })) })
      const t = await api.getTariffs()
      setTariffs(t)
      setMsg(`Tariff for “${utility}” saved. New analyses use it immediately.`)
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  if (!tariffs) return <div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-56" /></div>

  return (
    <div className="space-y-10 stagger">
      <Section title="Tariff settings" hint="The slab table powering every rupee calculation. Slab rates found on bills update this automatically per utility.">
        <div className="card space-y-5 p-6">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label" htmlFor="utility">Utility</label>
              <select id="utility" className="input !w-64" value={utility} onChange={(e) => pickUtility(e.target.value)}>
                {Object.keys(tariffs.utilities).map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <button className="btn-ghost" onClick={() => setRows([...rows, { from_units: null, to_units: null, rate: null, fixed_charge: rows[0]?.fixed_charge ?? 0 }])}>+ Add slab</button>
            <button className="btn-primary" onClick={save} disabled={saving}>{saving ? <Spinner /> : null} Save tariff</button>
          </div>
          {msg && <Banner kind="info">{msg}</Banner>}
          {error && <Banner kind="error">{error}</Banner>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-400">
                  <th className="p-2">From units</th><th className="p-2">To units (empty = top slab)</th>
                  <th className="p-2">Rate ₹/unit</th><th className="p-2">Fixed charge ₹</th><th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t border-slate-200/70 dark:border-white/10">
                    <td className="p-1"><input className="input !px-2 !py-1" type="number" aria-label="From units" value={r.from_units ?? ''} onChange={(e) => setCell(i, 'from_units', e.target.value)} /></td>
                    <td className="p-1"><input className="input !px-2 !py-1" type="number" aria-label="To units" value={r.to_units ?? ''} onChange={(e) => setCell(i, 'to_units', e.target.value)} /></td>
                    <td className="p-1"><input className="input !px-2 !py-1" type="number" step="any" aria-label="Rate" value={r.rate ?? ''} onChange={(e) => setCell(i, 'rate', e.target.value)} /></td>
                    <td className="p-1"><input className="input !px-2 !py-1" type="number" step="any" aria-label="Fixed charge" value={r.fixed_charge ?? ''} onChange={(e) => setCell(i, 'fixed_charge', e.target.value)} /></td>
                    <td className="p-1"><button className="btn-ghost !px-2 !py-1 text-xs" aria-label="Remove slab" onClick={() => setRows(rows.filter((_, j) => j !== i))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      <Section title="Assumptions & configuration" hint="Everything the engines assume, in one place.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="card p-5 text-sm space-y-2 text-slate-600 dark:text-slate-300">
            <p className="font-display font-bold text-slate-900 dark:text-white">Emission factor</p>
            <p>0.82 kg CO₂ per kWh — India grid average (configurable via the <code className="rounded bg-slate-100 dark:bg-white/10 px-1">WATTWISE_CO2_FACTOR</code> environment variable). This is the standard CEA-style grid factor assumption.</p>
            <p className="font-display font-bold text-slate-900 dark:text-white pt-2">Savings math</p>
            <p>Rupee savings are computed as cost(units) − cost(units − saved), so reductions always come off your most expensive slab first. CO₂ = units × emission factor.</p>
          </div>
          <div className="card p-5 text-sm space-y-2 text-slate-600 dark:text-slate-300">
            <p className="font-display font-bold text-slate-900 dark:text-white">Server configuration</p>
            <p><code className="rounded bg-slate-100 dark:bg-white/10 px-1">GROQ_API_KEY</code> — vision extraction (server-side only, never sent to the browser).</p>
            <p><code className="rounded bg-slate-100 dark:bg-white/10 px-1">GROQ_VISION_MODEL</code> — defaults to <code>meta-llama/llama-4-scout-17b-16e-instruct</code>.</p>
            <p>Sample data (12 months) is labelled <em>is_sample</em> and removable in one click from History.</p>
          </div>
        </div>
      </Section>
    </div>
  )
}

function normalize(rows) {
  return rows.map((r) => ({ from_units: r.from_units, to_units: r.to_units, rate: r.rate, fixed_charge: r.fixed_charge }))
}
