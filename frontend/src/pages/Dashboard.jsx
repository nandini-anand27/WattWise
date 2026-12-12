import React, { useEffect, useMemo, useState } from 'react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { api, fmt } from '../api.js'
import { useApp } from '../App.jsx'
import { Banner, CountUp, EmptyState, Section, Skeleton, Spinner, Stat } from '../components/ui.jsx'
import HealthScore from '../components/HealthScore.jsx'
import BillExplain from '../components/BillExplain.jsx'
import NeighbourBar from '../components/NeighbourBar.jsx'
import SeasonalForecast from '../components/SeasonalForecast.jsx'
import CarbonOffset from '../components/CarbonOffset.jsx'
import ShareCard from '../components/ShareCard.jsx'
import VoiceReadout from '../components/VoiceReadout.jsx'

const PALETTE = ['#16a06d', '#14b8a6', '#f59e0b', '#22c58a', '#2dd4bf', '#0d9488', '#fbbf24', '#4ade9b', '#0ea5e9', '#a3e635', '#86efc0', '#f97316']

export default function DashboardPage() {
  const { billId, setBillId, navigate, toast } = useApp()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [applied, setApplied] = useState(new Set())

  useEffect(() => { load() }, [billId])

  const load = async () => {
    setLoading(true); setError(null)
    try {
      let id = billId
      if (!id) {
        const bills = await api.listBills()
        if (!bills.length) { setData(null); setLoading(false); return }
        id = bills[0].id
        setBillId(id)
      }
      const a = await api.analyzeBill(id)
      setData(a)
      setApplied(new Set(a.top_actions.map((t) => t.action)))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  // Headline recomputes live from the toggled actions (best action per appliance,
  // so one appliance is never double-counted).
  const headline = useMemo(() => {
    if (!data) return { rupees: 0, kwh: 0, co2: 0 }
    const chosen = data.recommendations.filter((r) => applied.has(r.action))
    const bestPerAppliance = {}
    for (const r of chosen) if (!bestPerAppliance[r.appliance]) bestPerAppliance[r.appliance] = r
    const list = Object.values(bestPerAppliance)
    return {
      rupees: list.reduce((s, r) => s + r.rupees_saved, 0),
      kwh: list.reduce((s, r) => s + r.kwh_saved, 0),
      co2: list.reduce((s, r) => s + r.co2_saved, 0),
    }
  }, [data, applied])

  const toggle = async (action) => {
    const next = new Set(applied)
    next.has(action) ? next.delete(action) : next.add(action)
    setApplied(next)
    try { await api.applyAction(data.bill.id, action, next.has(action)) } catch { /* non-fatal */ }
  }

  const loadSample = async () => {
    try {
      const res = await api.sampleData(false)
      toast(`Loaded ${res.added} months of clearly-labelled sample bills.`)
      await load()
    } catch (e) { setError(e.message) }
  }

  if (loading) return <DashboardSkeleton />
  if (error) return <div className="space-y-4"><Banner kind="error">{error}</Banner></div>
  if (!data) {
    return (
      <EmptyState
        icon="🧾" title="No bills analysed yet"
        hint="Upload a photo of your electricity bill, or load clearly-labelled sample data to explore the dashboard."
        action={<div className="flex gap-2">
          <button className="btn-primary" onClick={() => navigate('upload')}>📸 Upload your bill</button>
          <button className="btn-ghost" onClick={loadSample}>🌱 Load sample data</button>
        </div>}
      />
    )
  }

  const { bill, slab_analysis: sa, appliance_breakdown: ab, equivalents: eq } = data
  const donut = (ab.items || []).map((i) => ({ name: i.name, value: i.scaled_kwh })).filter((d) => d.value > 0)

  return (
    <div className="space-y-10 stagger">
      {/* Headline */}
      <section className="card relative overflow-hidden p-8 sm:p-10">
        <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-gradient-to-br from-eco-400/25 to-tealx-400/15 blur-3xl animate-pulseGlow" aria-hidden="true" />
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-eco-600 dark:text-eco-300">
          {bill.utility || 'Your utility'} · {bill.billing_month || 'this month'} · {fmt.kwh(bill.units_kwh)} billed
        </p>
        <h1 className="mt-3 font-display text-3xl font-extrabold leading-tight text-slate-900 dark:text-white sm:text-4xl">
          You can save{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-eco-500 to-tealx-400">
            ₹<CountUp value={headline.rupees} />
          </span>{' '}
          and save <CountUp value={headline.co2} format={(v) => v.toFixed(1)} /> kg CO₂ every month
        </h1>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat icon="💰" label="Rupees / month" value={fmt.rs(headline.rupees)} sub="slab-aware saving from your real units" accent="eco" />
          <Stat icon="⚡" label="Units / month" value={fmt.kwh(headline.kwh)} sub="reduced at the top slab first" accent="amber" />
          <Stat icon="🌍" label="CO₂ avoided / month" value={fmt.kg(headline.co2)} sub={`at ${data.emission_factor} kg/kWh (India grid avg)`} accent="eco" />
          <Stat icon="💵" label="Marginal unit costs" value={fmt.rsExact(sa.marginal_rate)} sub={sa.next_threshold != null ? `${sa.units_to_next_slab} units until the next slab` : 'top slab — every extra unit is the priciest'} accent="sky" />
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button className="btn-primary" onClick={() => navigate('simulator')}>🎛️ Try the what-if simulator</button>
          <button className="btn-ghost" onClick={() => navigate('appliances')}>🔌 Review my appliances</button>
          <button className="btn-ghost" onClick={() => navigate('history')}>📈 See history &amp; insights</button>
          <ShareCard rupees={headline.rupees} co2Kg={headline.co2} month={bill.billing_month} utility={bill.utility} />
          <VoiceReadout rupees={headline.rupees} co2Kg={headline.co2} topActions={data.top_actions} month={bill.billing_month} />
          <WhatsAppShare rupees={headline.rupees} co2Kg={headline.co2} />
        </div>
      </section>

      {/* Slab visualization */}
      <Section title="Where your units sit in the tariff" hint="Progressive slabs mean your last units are the most expensive — that's what the marker shows.">
        <div className="card p-6">
          <SlabBar sa={sa} units={bill.units_kwh} />
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MiniStat label="Energy charges" value={fmt.rsExact(sa.energy_charges)} />
            <MiniStat label="Fixed charges" value={fmt.rsExact(sa.fixed_charge)} />
            <MiniStat label="Avg rate / unit" value={`₹${sa.avg_rate_per_unit.toFixed(2)}`} />
            {sa.next_threshold != null ? (
              <MiniStat label={`Next slab @ ${sa.next_threshold} units`} value={`+₹${sa.extra_rupees_per_unit_on_crossing.toFixed(2)}/unit`} highlight />
            ) : (
              <MiniStat label="Top slab" value="no higher slab" />
            )}
          </div>
        </div>
      </Section>

      {/* Top actions */}
      <Section title="Top moves for your home" hint="Toggle an action to include it in the headline. Every figure is computed through the slab engine.">
        <div className="grid gap-4 md:grid-cols-3">
          {data.top_actions.map((r, i) => (
            <ActionCard key={r.action} rec={r} index={i} applied={applied.has(r.action)} onToggle={() => toggle(r.action)} />
          ))}
          {!data.top_actions.length && (
            <div className="md:col-span-3"><Banner kind="warn">
              No recommendations yet — pick your appliances in “Appliances” so actions match what you actually own.
            </Banner></div>
          )}
        </div>
      </Section>

      {/* ── New features row ── */}
      <div className="grid gap-6 lg:grid-cols-2">
        <BillExplain billId={bill.id} />
        <HealthScore billId={bill.id} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <NeighbourBar billId={bill.id} />
        <SeasonalForecast billId={bill.id} />
      </div>

      <CarbonOffset co2KgPerMonth={headline.co2} />

      {/* Breakdown + equivalents */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Where your units go" hint={ab.note || 'Appliance shares are estimates, scaled so the total equals your billed kWh.'}>
          <div className="card p-6">
            {donut.length ? (
              <>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={donut} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="86%" paddingAngle={3} stroke="none">
                        {donut.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                      </Pie>
                      <Tooltip formatter={(v) => `${v} kWh/mo`} contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 24px rgba(2,44,34,.2)' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="mt-4 space-y-1.5 text-sm">
                  {donut.map((d, i) => (
                    <li key={d.name} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 truncate">
                        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
                        {d.name}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-600 dark:text-slate-300">{d.value} kWh</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <EmptyState icon="🔌" title="No appliances selected"
                hint="Tell WattWise what you own and this chart will attribute your billed units across them."
                action={<button className="btn-primary" onClick={() => navigate('appliances')}>Choose appliances</button>} />
            )}
            {ab.scaling_factor != null && donut.length > 0 && (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Estimates are scaled to match your bill (×{ab.scaling_factor}).
              </p>
            )}
            {ab.estimate_off_target && (
              <div className="mt-3"><Banner kind="warn">
                Your selected appliances don't fully explain your bill. Check hours of use or add missing appliances.
              </Banner></div>
            )}
          </div>
        </Section>

        <Section title="What that CO₂ means" hint="Yearly equivalents for the monthly saving above.">
          <div className="card grid gap-4 p-6 sm:grid-cols-2">
            <Stat icon="🌳" label="Trees' yearly uptake" value={<CountUp value={eq.trees_per_year} format={(v) => v.toFixed(0)} />} sub="mature trees needed to absorb the same CO₂ in a year" accent="eco" />
            <Stat icon="🚗" label="Km not driven / year" value={<CountUp value={eq.km_not_driven_per_year} format={(v) => Math.round(v).toLocaleString('en-IN')} />} sub="petrol-car km emitting the same CO₂" accent="amber" />
            <div className="sm:col-span-2 rounded-2xl border border-eco-300/50 dark:border-eco-400/20 bg-eco-50/70 dark:bg-eco-400/5 p-4 text-sm text-slate-600 dark:text-slate-300">
              <p className="font-semibold text-slate-800 dark:text-slate-100">Why your last unit matters more than your first</p>
              <p className="mt-1">
                You're paying ₹{sa.marginal_rate.toFixed(2)} for each marginal unit
                {sa.next_threshold != null ? ` and only ${sa.units_to_next_slab} units from a slab that charges ₹${(sa.next_rate ?? 0).toFixed(2)}/unit` : ' — at the top slab already'}.
                Shaving peak-hour AC or geyser use attacks exactly those units first.
              </p>
            </div>
          </div>
        </Section>
      </div>
    </div>
  )
}

function MiniStat({ label, value, highlight }) {
  return (
    <div className={`rounded-xl border px-4 py-3 ${highlight ? 'border-amberx-400/70 bg-amberx-400/10' : 'border-slate-200/70 dark:border-white/10 bg-white/60 dark:bg-white/5'}`}>
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">{value}</div>
    </div>
  )
}

// Horizontal stacked slab bar with a "you are here" marker before the next threshold.
function SlabBar({ sa, units }) {
  const charged = sa.slabs.filter((s) => s.units_charged > 0)
  const totalCharged = charged.reduce((s, x) => s + x.units_charged, 0) || 1
  const markerPct = sa.next_threshold != null
    ? Math.min(100, (units / sa.next_threshold) * 100)
    : 100
  return (
    <div>
      <div className="relative h-12 w-full overflow-hidden rounded-2xl bg-slate-200/70 dark:bg-white/10">
        <div className="flex h-full w-full">
          {charged.map((s, i) => (
            <div key={i} className="h-full flex items-center justify-center overflow-hidden text-[11px] font-bold text-white transition-all duration-700"
              style={{ width: `${(s.units_charged / totalCharged) * 100}%`, background: `linear-gradient(90deg, ${PALETTE[i % PALETTE.length]}, ${PALETTE[(i + 1) % PALETTE.length]})` }}
              title={`${s.units_charged} units @ ₹${s.rate}/unit = ₹${s.amount}`}>
              {s.units_charged >= totalCharged * 0.12 ? `${s.units_charged} u @ ₹${s.rate}` : ''}
            </div>
          ))}
        </div>
        {sa.next_threshold != null && (
          <div className="absolute top-0 bottom-0 border-l-[3px] border-dashed border-white/90 dark:border-white" style={{ left: `${markerPct}%` }} aria-hidden="true">
            <span className="absolute -top-0.5 left-1.5 rounded-b-lg bg-white px-1.5 py-0.5 text-[10px] font-extrabold text-eco-700 shadow">
              next slab @ {sa.next_threshold} u
            </span>
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {sa.slabs.map((s, i) => (
          <span key={i} className={`chip ${s.units_charged > 0 ? 'bg-eco-100 text-eco-800 dark:bg-eco-400/15 dark:text-eco-200' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400'}`}>
            {s.from_units}–{s.to_units ?? '∞'} u · ₹{s.rate}/u{s.units_charged > 0 ? ` · ${s.units_charged} u charged` : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

function ActionCard({ rec, index, applied, onToggle }) {
  return (
    <div className={`card card-hover p-5 transition-all ${applied ? 'ring-2 ring-eco-500/70' : ''}`} style={{ animationDelay: `${index * 90}ms` }}>
      <div className="flex items-start justify-between gap-2">
        <span className="chip bg-eco-100 text-eco-800 dark:bg-eco-400/15 dark:text-eco-200">{rec.appliance}</span>
        <button role="switch" aria-checked={applied} aria-label={`Apply: ${rec.action}`}
          onClick={onToggle}
          className={`grid h-7 w-12 place-items-center rounded-full border transition-all cursor-pointer ${applied ? 'border-eco-600 bg-gradient-to-r from-eco-600 to-tealx-500 text-white' : 'border-slate-300 dark:border-white/20 bg-white dark:bg-white/10'}`}>
          <span className={`block h-5 w-5 rounded-full transition-transform ${applied ? 'translate-x-2.5 bg-white' : '-translate-x-2.5 bg-slate-300 dark:bg-white/40'}`} />
        </button>
      </div>
      <p className="mt-3 font-display text-base font-bold leading-snug text-slate-900 dark:text-white">{rec.action}</p>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <Pill label="₹ saved/mo" value={fmt.rs(rec.rupees_saved)} accent="eco" />
        <Pill label="kWh saved/mo" value={fmt.kwh(rec.kwh_saved)} accent="amber" />
        <Pill label="kg CO₂/mo" value={fmt.kg(rec.co2_saved)} accent="sky" />
      </div>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        You are {applied ? 'counting' : 'not counting'} this in your headline total.
      </p>
    </div>
  )
}

function Pill({ label, value, accent }) {
  const cls = {
    eco: 'bg-eco-100 text-eco-800 dark:bg-eco-400/15 dark:text-eco-200',
    amber: 'bg-amberx-400/20 text-amber-800 dark:text-amber-300',
    sky: 'bg-sky-100 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300',
  }[accent]
  return (
    <div className={`rounded-xl px-2 py-2 ${cls}`}>
      <div className="font-display text-sm font-extrabold">{value}</div>
      <div className="text-[10px] font-bold uppercase tracking-wide opacity-80">{label}</div>
    </div>
  )
}

function WhatsAppShare({ rupees, co2Kg }) {
  if (!rupees || rupees <= 0) return null
  const text = encodeURIComponent(`⚡ I just analysed my electricity bill with WattWise!\n\nI can save ₹${Math.round(rupees)} and ${Number(co2Kg).toFixed(1)} kg CO₂ every month.\n\nYour bill tells you what you owe — WattWise tells you what to do about it.`)
  return (
    <a href={`https://wa.me/?text=${text}`} target="_blank" rel="noopener noreferrer"
      className="btn-ghost gap-2" aria-label="Share on WhatsApp">
      <span aria-hidden="true">💬</span> WhatsApp
    </a>
  )
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="card p-8 space-y-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-3/4" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      </div>
      <Skeleton className="h-40" />
      <div className="grid gap-4 md:grid-cols-3">
        {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-48" />)}
      </div>
    </div>
  )
}
