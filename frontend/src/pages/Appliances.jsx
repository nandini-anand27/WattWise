import React, { useEffect, useMemo, useState } from 'react'
import { api } from '../api.js'
import { useApp } from '../App.jsx'
import { Banner, Section, Skeleton, Spinner } from '../components/ui.jsx'

const PLACE_TYPES = [
  { id: 'home',    label: '🏠 Home',           hint: 'AC, fridge, geyser, fans, lights',         color: 'from-eco-600 to-tealx-500' },
  { id: 'hostel',  label: '🛏️ Hostel room',    hint: 'Fan, laptop, lights, charger',              color: 'from-sky-500 to-tealx-400' },
  { id: 'campus',  label: '🏫 Campus / Office', hint: 'Many ACs, PCs, projectors, pumps',          color: 'from-violet-500 to-indigo-500' },
]

export default function AppliancesPage() {
  const { navigate, toast } = useApp()
  const [data, setData] = useState(null)
  const [place, setPlace] = useState('home')
  const [sel, setSel] = useState({})
  const [search, setSearch] = useState('')
  const [customLib, setCustomLib] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [custom, setCustom] = useState({ name: '', wattage: '' })
  const [presetFlash, setPresetFlash] = useState(false) // triggers re-render animation

  useEffect(() => {
    ;(async () => {
      try {
        const d = await api.getAppliances()
        setData(d)
        setPlace(d.place_type || 'home')
        const m = {}
        for (const u of d.user || []) m[u.name] = { wattage: u.wattage, hours: u.hours_per_day, quantity: u.quantity, custom: !!u.is_custom }
        setSel(m)
      } catch (e) { setError(e.message) }
    })()
  }, [])

  const lib = useMemo(() => [...(data?.library || []), ...customLib], [data, customLib])
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? lib.filter((l) => l.name.toLowerCase().includes(q)) : lib
  }, [lib, search])

  const applyPreset = async (type) => {
    setPlace(type)
    const defaults = data?.place_defaults?.[type] || {}
    const byName = Object.fromEntries((data?.library || []).map((l) => [l.name, l]))
    const m = {}
    for (const [name, [qty, hours]] of Object.entries(defaults)) {
      const libItem = byName[name]
      if (libItem) m[name] = { wattage: libItem.wattage, hours, quantity: qty, custom: false }
    }
    setSel(m)
    // Flash animation to show the grid repopulating
    setPresetFlash(false)
    requestAnimationFrame(() => setPresetFlash(true))
    // Auto-save preset so dashboard + simulator update immediately
    try {
      await api.saveAppliances({ place_type: type, preset_only: true })
      toast(`✅ Switched to ${PLACE_TYPES.find(p => p.id === type)?.label} preset — dashboard and simulator updated.`)
    } catch { /* silent, user can manually save */ }
  }

  const toggle = (item) => setSel((s) => {
    const next = { ...s }
    if (next[item.name]) delete next[item.name]
    else next[item.name] = { wattage: item.wattage, hours: item.typical_hours ?? 4, quantity: 1, custom: !!item.is_custom }
    return next
  })

  const setField = (name, field, value) => setSel((s) => ({
    ...s, [name]: { ...(s[name] || {}), [field]: field === 'quantity' ? Math.max(1, Number(value) || 1) : Number(value) },
  }))

  const addCustom = () => {
    const name = custom.name.trim()
    const wattage = Number(custom.wattage)
    if (!name || !Number.isFinite(wattage) || wattage <= 0) {
      setError('Custom appliance needs a name and a positive wattage.')
      return
    }
    setError(null)
    const fullName = `${name} (custom)`
    setCustomLib((c) => [...c, { name: fullName, wattage, typical_hours: 2, is_custom: true }])
    setSel((s) => ({ ...s, [fullName]: { wattage, hours: 2, quantity: 1, custom: true } }))
    setCustom({ name: '', wattage: '' })
    toast(`Added "${fullName}" to your checklist.`)
  }

  const save = async () => {
    setSaving(true); setError(null)
    try {
      const items = Object.entries(sel).map(([name, v]) => ({
        name, wattage: Number(v.wattage), hours_per_day: Number(v.hours), quantity: Number(v.quantity || 1), is_custom: !!v.custom,
      }))
      const res = await api.saveAppliances({ place_type: place, items })
      toast(`✅ Saved ${res.count} appliances — dashboard & simulator now reflect your selection.`)
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  if (!data) return <div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-64" /><Skeleton className="h-48" /></div>

  const selectedNames = Object.keys(sel)
  const selectedCount = selectedNames.length

  return (
    <div className="space-y-10 stagger">
      {/* ── Place-type selector ── */}
      <Section title="What kind of space?" hint="One click swaps the whole checklist — watch the grid repopulate instantly.">
        <div className="grid gap-4 sm:grid-cols-3">
          {PLACE_TYPES.map((p) => (
            <button key={p.id} onClick={() => applyPreset(p.id)} aria-pressed={place === p.id}
              className={`group relative card card-hover overflow-hidden p-5 text-left transition-all duration-300
                ${place === p.id ? 'ring-2 ring-eco-500/70 shadow-xl' : 'hover:scale-[1.02]'}`}>
              {place === p.id && (
                <div className={`absolute inset-0 opacity-10 bg-gradient-to-br ${p.color}`} aria-hidden="true" />
              )}
              <div className="font-display text-xl font-bold text-slate-900 dark:text-white">{p.label}</div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{p.hint}</div>
              {place === p.id ? (
                <div className="mt-3 chip bg-eco-100 text-eco-800 dark:bg-eco-400/20 dark:text-eco-200 animate-popIn">
                  ✓ active preset
                </div>
              ) : (
                <div className="mt-3 text-xs text-slate-400 group-hover:text-eco-600 transition-colors">
                  Click to load preset →
                </div>
              )}
            </button>
          ))}
        </div>
      </Section>

      {/* ── Appliance checklist ── */}
      <Section
        title={`Your appliances ${selectedCount > 0 ? `(${selectedCount} selected)` : ''}`}
        hint="Tick what you own. Only ticked items appear in the breakdown, recommendations, and simulator."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <input className="input !w-52" type="search" placeholder="Search appliances…" value={search}
              onChange={(e) => setSearch(e.target.value)} aria-label="Search appliances" />
            <button className="btn-primary" onClick={save} disabled={saving}>
              {saving ? <Spinner /> : '💾'} Save selection
            </button>
          </div>
        }
      >
        {/* Custom appliance form */}
        <div className="card flex flex-wrap items-end gap-3 p-4 mb-4">
          <div className="grow min-w-[160px]">
            <label className="label" htmlFor="c-name">Add custom appliance</label>
            <input id="c-name" className="input" placeholder="e.g. Aquarium heater" value={custom.name}
              onChange={(e) => setCustom({ ...custom, name: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && addCustom()} />
          </div>
          <div className="w-32">
            <label className="label" htmlFor="c-wattage">Wattage (W)</label>
            <input id="c-wattage" className="input" type="number" min={1} value={custom.wattage}
              onChange={(e) => setCustom({ ...custom, wattage: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && addCustom()} />
          </div>
          <button className="btn-ghost" onClick={addCustom}>+ Add</button>
        </div>

        {/* Grid — key on presetFlash so it re-mounts and replays stagger animation */}
        <div key={`${place}-${presetFlash}`} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 stagger">
          {filtered.map((item) => {
            const on = !!sel[item.name]
            return (
              <button key={item.name} role="checkbox" aria-checked={on}
                aria-label={`${item.name}, ${item.wattage} watts`}
                onClick={() => toggle(item)}
                className={`card card-hover relative flex flex-col items-center gap-2 p-4 text-center outline-none
                  focus-visible:ring-2 focus-visible:ring-eco-400 transition-all duration-200
                  ${on ? 'ring-2 ring-eco-500/70 bg-eco-50/80 dark:bg-eco-400/10 scale-[1.03]' : 'hover:scale-[1.02]'}`}>
                {/* tick badge */}
                <span className={`absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full border-2 text-sm font-black transition-all duration-200
                  ${on ? 'tickpop border-eco-600 bg-eco-600 text-white shadow-md shadow-eco-600/40' : 'border-slate-300 dark:border-white/25 text-transparent'}`}
                  aria-hidden="true">✓</span>
                <span className="text-3xl" aria-hidden="true">{item.icon || '🔌'}</span>
                <span className="text-xs font-semibold leading-tight text-slate-800 dark:text-slate-100 text-center">{item.name}</span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">{item.wattage} W · ~{item.typical_hours ?? 2} h/day</span>
              </button>
            )
          })}
        </div>
      </Section>

      {/* ── Fine-tune table ── */}
      {selectedNames.length > 0 && (
        <Section title="Fine-tune your selection"
          hint="These numbers feed the donut chart and all recommendations.">
          <div className="card overflow-x-auto p-2">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-400">
                  <th className="p-3">Appliance</th>
                  <th className="p-3">Qty</th>
                  <th className="p-3">Hours / day</th>
                  <th className="p-3">Wattage (W)</th>
                  <th className="p-3">Est. kWh/mo</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {selectedNames.map((name) => {
                  const v = sel[name]
                  const kwh = ((v.wattage * v.hours * 30 * (v.quantity || 1)) / 1000).toFixed(0)
                  return (
                    <tr key={name} className="border-t border-slate-200/70 dark:border-white/10 hover:bg-eco-50/40 dark:hover:bg-white/5 transition-colors">
                      <td className="p-3 font-semibold">{name}</td>
                      <td className="p-3">
                        <input className="input !w-16 !py-1 text-center" type="number" min={1}
                          value={v.quantity} onChange={(e) => setField(name, 'quantity', e.target.value)} />
                      </td>
                      <td className="p-3">
                        <input className="input !w-20 !py-1" type="number" min={0} max={24} step={0.5}
                          value={v.hours} onChange={(e) => setField(name, 'hours', e.target.value)} />
                      </td>
                      <td className="p-3">
                        <input className="input !w-20 !py-1" type="number" min={1}
                          value={v.wattage} onChange={(e) => setField(name, 'wattage', e.target.value)} />
                      </td>
                      <td className="p-3 tabular-nums font-bold text-eco-700 dark:text-eco-300">{kwh}</td>
                      <td className="p-3 text-right">
                        <button className="btn-ghost !px-2 !py-1 text-xs"
                          onClick={() => toggle({ name, wattage: v.wattage })}>✕</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" onClick={save} disabled={saving}>
          {saving ? <Spinner /> : '💾'} Save selection
        </button>
        <button className="btn-ghost" onClick={() => navigate('dashboard')}>→ Open dashboard</button>
        <button className="btn-ghost" onClick={() => navigate('simulator')}>→ Open simulator</button>
      </div>

      <Banner kind="info">
        Estimates are scaled to match your billed kWh — the donut always sums to your real bill.
        Only selected appliances drive recommendations and simulator sliders.
      </Banner>
      {error && <Banner kind="error">{error}</Banner>}
    </div>
  )
}
