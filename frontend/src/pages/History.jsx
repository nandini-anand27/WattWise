import React, { useEffect, useRef, useState } from 'react'
import { AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { api, fmt } from '../api.js'
import { useApp } from '../App.jsx'
import { Banner, CountUp, EmptyState, Section, Skeleton, Stat } from '../components/ui.jsx'

export default function HistoryPage() {
  const { billId, setBillId, navigate, toast } = useApp()
  const [insights, setInsights] = useState(null)
  const [bills, setBills] = useState([])
  const [loading, setLoading] = useState(true)
  const [batching, setBatching] = useState(false)
  const [batchMsg, setBatchMsg] = useState(null)
  const [error, setError] = useState(null)
  const batchRef = useRef(null)

  const load = async () => {
    setLoading(true); setError(null)
    try {
      const [ins, bl] = await Promise.all([api.insights(), api.listBills()])
      setInsights(ins); setBills(bl)
    } catch (e) { setError(e.message) } finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  const loadSample = async () => {
    try {
      const res = await api.sampleData(false)
      toast(`Loaded ${res.added} months of sample data (clearly labelled).`)
      await load()
    } catch (e) { setError(e.message) }
  }
  const clearSample = async () => {
    try {
      const res = await api.sampleData(true)
      toast(`Removed ${res.cleared} sample bills.`)
      await load()
    } catch (e) { setError(e.message) }
  }

  // Batch upload: read every photo, extract, and save each bill.
  const batchUpload = async (files) => {
    const list = Array.from(files || []).filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name))
    if (!list.length) return
    setBatching(true); setBatchMsg(`Reading 0/${list.length} bills…`); setError(null)
    let ok = 0
    const failures = []
    for (let i = 0; i < list.length; i++) {
      setBatchMsg(`Reading ${i + 1}/${list.length} bills — ${list[i].name}`)
      try {
        const draft = await api.uploadBill(list[i])
        const units = Number(draft.units_kwh)
        if (!units || units <= 0) throw new Error('units not readable')
        await api.saveBill({
          utility: draft.utility || null,
          billing_month: draft.billing_month || null,
          period_start: draft.period_start || null,
          period_end: draft.period_end || null,
          units_kwh: units,
          amount_total: draft.amount_total ?? null,
          energy_charges: draft.energy_charges ?? null,
          fixed_charges: draft.fixed_charges ?? null,
          taxes: draft.taxes ?? null,
          sanctioned_load: draft.sanctioned_load ?? null,
          image_path: draft.image_path || null,
          raw_json: { extraction: draft, batch: true },
          slabs: (draft.slabs || []).map((s) => ({
            from_units: s.from_units ?? null, to_units: s.to_units ?? null,
            units_charged: s.units_charged ?? null, rate: s.rate ?? null, amount: s.amount ?? null,
          })),
        })
        ok++
      } catch (e) {
        failures.push(`${list[i].name}: ${e.message}`)
      }
    }
    setBatching(false)
    setBatchMsg(null)
    if (ok) toast(`Added ${ok} bill${ok > 1 ? 's' : ''} from batch upload.`)
    if (failures.length) setError(`Some bills need manual entry → ${failures.join(' | ')}`)
    await load()
  }

  if (loading) return <div className="space-y-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-72" /><Skeleton className="h-48" /></div>

  const series = (insights?.series || []).map((s) => ({
    month: String(s.billing_month || '').slice(2), units: s.units_kwh,
    amount: s.amount_total, co2: Math.round((s.units_kwh || 0) * 0.82 * 10) / 10,
  }))

  return (
    <div className="space-y-10 stagger">
      <Section
        title="Your electricity story"
        hint="Every analysed bill is stored locally; this trend updates as you add more."
        right={<div className="flex flex-wrap gap-2">
          <input ref={batchRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only"
            onChange={(e) => batchUpload(e.target.files)} aria-label="Batch upload bills" />
          <button className="btn-primary" onClick={() => batchRef.current?.click()} disabled={batching}>📤 Batch upload bills</button>
          {!bills.some((b) => b.is_sample) && <button className="btn-ghost" onClick={loadSample}>🌱 Load sample data</button>}
          {bills.some((b) => b.is_sample) && <button className="btn-ghost" onClick={clearSample}>🧹 Remove sample data</button>}
        </div>}
      >
        {batching && <div className="mb-4"><Banner kind="info">{batchMsg}</Banner></div>}
        {error && <div className="mb-4"><Banner kind="error">{error}</Banner></div>}

        {!series.length ? (
          <EmptyState icon="📈" title="No history yet"
            hint="Upload one or many bills (batch upload) — or load clearly-labelled sample data to see the trend screen in action."
            action={<button className="btn-primary" onClick={loadSample}>🌱 Load sample data</button>} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card p-5">
              <h3 className="mb-3 font-display font-bold text-slate-800 dark:text-slate-100">Units &amp; CO₂ per month</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={series}>
                    <defs>
                      <linearGradient id="gu" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#16a06d" stopOpacity={0.6} />
                        <stop offset="100%" stopColor="#16a06d" stopOpacity={0.05} />
                      </linearGradient>
                      <linearGradient id="gc" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.5} />
                        <stop offset="100%" stopColor="#f59e0b" stopOpacity={0.05} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,140,130,.25)" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={{ borderRadius: 12, border: 'none' }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area type="monotone" dataKey="units" name="Units consumed (kWh)" stroke="#16a06d" fill="url(#gu)" strokeWidth={2} />
                    <Area type="monotone" dataKey="co2" name="CO₂ emitted (kg)" stroke="#f59e0b" fill="url(#gc)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <h3 className="mb-3 font-display font-bold text-slate-800 dark:text-slate-100">Rupees per month</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,140,130,.25)" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => fmt.rs(v)} contentStyle={{ borderRadius: 12, border: 'none' }} />
                    <Line type="monotone" dataKey="amount" name="Bill (₹)" stroke="#0d9488" strokeWidth={3} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </Section>

      {insights && insights.series.length > 1 && (
        <Section title="Insights from your history" hint="Detected peaks, biggest jumps and the next-month prediction.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat icon="🔥" label="Peak usage month"
              value={`${insights.peak.billing_month} · ${fmt.kwh(insights.peak.units_kwh)}`}
              sub={insights.peak.billing_month && ['03', '04', '05', '06'].includes(insights.peak.billing_month.slice(5)) ? 'summer AC season' : 'check geyser/heater use'} accent="amber" />
            <Stat icon="📈" label="Biggest jump"
              value={`+${insights.biggest_jump.jump_units} kWh`}
              sub={`${insights.biggest_jump.from_month} → ${insights.biggest_jump.to_month}: ${insights.biggest_jump.reason}`} accent="sky" />
            <Stat icon="🔮" label={`Predicted ${insights.prediction.next_month_label}`}
              value={<><CountUp value={insights.prediction.units} /> kWh</>}
              sub={`≈ ${fmt.rs(insights.prediction.rupees)} · ${fmt.kg(insights.prediction.co2_kg)} CO₂ (${insights.prediction.basis})`} accent="eco" />
            <Stat icon="⚖️" label="Latest month-over-month"
              value={(insights.month_over_month.slice(-1)[0]?.change_pct >= 0 ? '+' : '') + (insights.month_over_month.slice(-1)[0]?.change_pct ?? 0) + '%'}
              sub="units vs previous month" accent="eco" />
          </div>
        </Section>
      )}

      <Section title="All bills" hint="Sample bills are labelled and can be removed in one click; real uploads are kept separately.">
        <div className="card overflow-x-auto p-2">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-slate-400">
                <th className="p-3">Month</th><th className="p-3">Utility</th><th className="p-3">Units</th>
                <th className="p-3">Amount</th><th className="p-3">Source</th><th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {bills.map((b) => (
                <tr key={b.id} className={`border-t border-slate-200/70 dark:border-white/10 transition-colors hover:bg-eco-50/60 dark:hover:bg-white/5 ${b.id === billId ? 'bg-eco-100/50 dark:bg-eco-400/10' : ''}`}>
                  <td className="p-3 font-semibold">{b.billing_month || '—'}</td>
                  <td className="p-3">{b.utility || '—'}</td>
                  <td className="p-3 tabular-nums">{fmt.kwh(b.units_kwh)}</td>
                  <td className="p-3 tabular-nums">{fmt.rs(b.amount_total)}</td>
                  <td className="p-3">{b.is_sample
                    ? <span className="chip bg-amberx-400/20 text-amber-700 dark:text-amber-300">sample data</span>
                    : <span className="chip bg-eco-100 text-eco-800 dark:bg-eco-400/15 dark:text-eco-200">real upload</span>}</td>
                  <td className="p-3 text-right">
                    <button className="btn-ghost !px-3 !py-1 text-xs" onClick={() => { setBillId(b.id); navigate('dashboard') }}>Dashboard</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  )
}
