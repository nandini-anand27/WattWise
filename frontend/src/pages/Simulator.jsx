import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, fmt } from '../api.js'
import { useApp } from '../App.jsx'
import { Banner, CountUp, EmptyState, Section, Skeleton } from '../components/ui.jsx'

// AC setpoint → effective-hours multiplier (BEE rule of thumb: 6% per °C vs 24°C)
function acTempFactor(temp) { return 1 + (24 - temp) * 0.06 }

export default function SimulatorPage() {
  const { navigate } = useApp()
  const [appl, setAppl] = useState(null)
  const [bill, setBill] = useState(null)
  const [sim, setSim] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [ov, setOv] = useState({})       // { name: { hours, quantity } }
  const [acTemp, setAcTemp] = useState(20) // start at 20°C so slider has dramatic room
  const [geyserMin, setGeyserMin] = useState(45)
  const rafRef = useRef(null)
  const simDataRef = useRef({ ov: {}, acTemp: 20, geyserMin: 45, bill: null, appl: null })

  useEffect(() => {
    ;(async () => {
      try {
        const [a, bills] = await Promise.all([api.getAppliances(), api.listBills()])
        const base = bills.find((b) => !b.is_sample) || bills[0] || null
        setBill(base)
        setAppl(a)
        const init = {}
        for (const it of a.user || []) init[it.name] = { hours: it.hours_per_day, quantity: it.quantity }
        setOv(init)
        simDataRef.current = { ov: init, acTemp: 20, geyserMin: 45, bill: base, appl: a }
      } catch (e) {
        setError(e.message)
      }
    })()
  }, [])

  const acName = useMemo(() => (appl?.user || []).find((u) => /air conditioner/i.test(u.name))?.name, [appl])
  const geyserName = useMemo(() => (appl?.user || []).find((u) => /geyser/i.test(u.name))?.name, [appl])

  // Runs the simulation with CURRENT ref state — called on every slider tick via rAF
  const runSim = useCallback(async () => {
    const { ov: curOv, acTemp: curTemp, geyserMin: curGeyser, bill: curBill, appl: curAppl } = simDataRef.current
    if (!curBill || !curAppl) return
    setBusy(true)
    try {
      const before = (curAppl.user || []).map((u) => ({
        name: u.name, wattage: u.wattage, hours_per_day: u.hours_per_day, quantity: u.quantity,
      }))
      const after = (curAppl.user || []).map((u) => {
        let hours = curOv[u.name]?.hours ?? u.hours_per_day
        const quantity = curOv[u.name]?.quantity ?? u.quantity
        if (acName && u.name === acName) hours = hours * acTempFactor(curTemp)
        if (geyserName && u.name === geyserName) hours = curGeyser / 60
        return { name: u.name, wattage: u.wattage, hours_per_day: hours, quantity }
      })
      const res = await api.simulate({
        bill_id: curBill.id, units: curBill.units_kwh, utility: curBill.utility, before, after,
      })
      setSim(res)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }, [acName, geyserName])

  // Initial run once data is loaded
  useEffect(() => { if (bill && appl) { simDataRef.current.bill = bill; simDataRef.current.appl = appl; runSim() } }, [bill, appl])

  // Throttle sim calls to one per animation frame so dragging feels instant
  const scheduleSim = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => { runSim() })
  }, [runSim])

  const setAcTempLive = (v) => {
    setAcTemp(v); simDataRef.current.acTemp = v; scheduleSim()
  }
  const setGeyserLive = (v) => {
    setGeyserMin(v); simDataRef.current.geyserMin = v; scheduleSim()
  }
  const setOverride = (name, field, value) => {
    const next = { ...simDataRef.current.ov, [name]: { ...(simDataRef.current.ov[name] || {}), [field]: value } }
    setOv(next); simDataRef.current.ov = next; scheduleSim()
  }

  if (error && !appl) return <Banner kind="error">{error}</Banner>
  if (!appl || !bill) return <div className="space-y-4"><Skeleton className="h-8 w-52" /><Skeleton className="h-72" /></div>

  const sliderItems = appl.user || []
  const saving = sim && sim.cost_delta < 0
  const delta = sim ? Math.abs(sim.cost_delta) : 0
  const co2Delta = sim ? Math.abs(sim.co2_delta) : 0

  return (
    <div className="space-y-10 stagger">
      <Section
        title="🎛️ What-if simulator"
        hint="Every slider tick reruns the slab engine instantly — watch your bill change live."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip bg-eco-100 text-eco-800 dark:bg-eco-400/15 dark:text-eco-200">
              Base: {fmt.kwh(bill.units_kwh)} · {bill.billing_month || 'latest bill'}
            </span>
            {sim && (
              <span className={`chip font-extrabold text-base px-4 py-2 transition-all duration-500 ${saving ? 'bg-eco-500 text-white' : 'bg-rose-500 text-white'}`}>
                {saving ? '↓' : '↑'} {fmt.rs(delta)} / month
              </span>
            )}
          </div>
        }
      >
        {!sliderItems.length ? (
          <EmptyState icon="🔌" title="Pick your appliances first"
            hint="Sliders only appear for appliances you've told WattWise you own."
            action={<button className="btn-primary" onClick={() => navigate('appliances')}>Choose appliances</button>} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* ── Sliders ── */}
            <div className="card space-y-7 p-6">
              {/* AC Temperature — hero slider */}
              {acName && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="label !mb-0" htmlFor="temp">❄️ AC temperature setpoint</label>
                    <span className={`font-display text-2xl font-extrabold tabular-nums transition-colors ${acTemp <= 24 ? 'text-eco-600 dark:text-eco-300' : 'text-rose-500'}`}>
                      {acTemp}°C
                    </span>
                  </div>
                  <input id="temp" type="range" min={16} max={30} step={1} value={acTemp}
                    onChange={(e) => setAcTempLive(Number(e.target.value))} />
                  <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                    <span>16°C (coolest)</span><span className="text-eco-600 font-bold">24°C BEE ideal</span><span>30°C</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Each °C above 24°C saves ~6% of AC energy.</p>
                </div>
              )}

              {/* Geyser */}
              {geyserName && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="label !mb-0" htmlFor="geyser">🚿 Geyser minutes / day</label>
                    <span className="font-display text-2xl font-extrabold tabular-nums text-eco-600 dark:text-eco-300">{geyserMin} min</span>
                  </div>
                  <input id="geyser" type="range" min={0} max={90} step={5} value={geyserMin}
                    onChange={(e) => setGeyserLive(Number(e.target.value))} />
                  <div className="mt-1 flex justify-between text-[10px] text-slate-400"><span>0</span><span>90 min</span></div>
                </div>
              )}

              {/* Per-appliance hours */}
              {sliderItems.map((u) => (
                <div key={u.name}>
                  <div className="flex items-center justify-between mb-1">
                    <label className="label !mb-0" htmlFor={`h-${u.name}`}>{u.name}</label>
                    <span className="font-display text-lg font-extrabold text-eco-600 dark:text-eco-300 tabular-nums">
                      {(ov[u.name]?.hours ?? u.hours_per_day).toFixed(1)} h/day
                    </span>
                  </div>
                  <input id={`h-${u.name}`} type="range" min={0} max={24} step={0.5}
                    value={ov[u.name]?.hours ?? u.hours_per_day}
                    onChange={(e) => setOverride(u.name, 'hours', Number(e.target.value))} />
                </div>
              ))}
            </div>

            {/* ── Live result panel ── */}
            <div className="card p-6">
              {!sim ? (
                <div className="space-y-4"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
              ) : (
                <div className="space-y-5">
                  {/* Big saving badge */}
                  <div className={`rounded-2xl p-5 text-center transition-all duration-500 ${saving ? 'bg-gradient-to-br from-eco-500 to-tealx-500' : 'bg-gradient-to-br from-rose-500 to-orange-500'}`}>
                    <div className="text-white/80 text-xs font-bold uppercase tracking-widest mb-1">
                      {saving ? '💚 Monthly saving' : '⚠️ Monthly increase'}
                    </div>
                    <div className="font-display text-5xl font-extrabold text-white">
                      {saving ? '-' : '+'}<CountUp value={delta} format={(v) => `₹${Math.round(v).toLocaleString('en-IN')}`} duration={400} />
                    </div>
                    <div className="mt-1 text-white/80 text-sm font-semibold">
                      {saving ? '-' : '+'}<CountUp value={co2Delta} format={(v) => `${v.toFixed(1)} kg CO₂`} duration={400} />
                    </div>
                  </div>

                  {/* Before → After grid */}
                  <div className="grid grid-cols-2 gap-3">
                    <BeforeAfter label="Next bill" before={fmt.rs(sim.cost_before)} after={fmt.rs(sim.cost_after)} positive={saving} />
                    <BeforeAfter label="Units" before={fmt.kwh(sim.units_before)} after={fmt.kwh(sim.units_after)} positive={saving} />
                    <BeforeAfter label="CO₂ / month" before={fmt.kg(sim.co2_before)} after={fmt.kg(sim.co2_after)} positive={saving} />
                    <BeforeAfter label="Marginal ₹/unit" before={`₹${sim.slabs_before.marginal_rate.toFixed(2)}`} after={`₹${sim.slabs_after.marginal_rate.toFixed(2)}`} positive={saving} />
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Every number runs through the slab engine on your actual tariff — not an estimate.
                    {sim.slabs_after.next_threshold != null
                      ? ` After this change you'd be ${sim.slabs_after.units_to_next_slab} units below the ₹${sim.slabs_after.marginal_rate.toFixed(2)}/unit slab.`
                      : ' You are already in the top slab — reductions save at the highest rate first.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </Section>
      {error && <Banner kind="error">{error}</Banner>}
    </div>
  )
}

function BeforeAfter({ label, before, after, positive }) {
  return (
    <div className="rounded-2xl border border-slate-200/70 dark:border-white/10 bg-white/60 dark:bg-white/5 p-3">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-1 flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-white font-display">
        <span className="opacity-50 line-through">{before}</span>
        <span aria-hidden="true" className="opacity-40">→</span>
        <span className={positive ? 'text-eco-600 dark:text-eco-300' : 'text-rose-500'}>{after}</span>
      </div>
    </div>
  )
}
