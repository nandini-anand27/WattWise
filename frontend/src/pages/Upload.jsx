import React, { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'
import { useApp } from '../App.jsx'
import { Banner, Spinner, Section, CountUp } from '../components/ui.jsx'

// Fetch which Groq vision models are live right now
async function fetchModelStatus() {
  try {
    const r = await fetch('/api/health/models')
    if (!r.ok) return null
    return await r.json()
  } catch { return null }
}

const NUM_FIELDS = [
  ['units_kwh', 'Units consumed (kWh) *'],
  ['amount_total', 'Total amount payable (₹)'],
  ['energy_charges', 'Energy charges (₹)'],
  ['fixed_charges', 'Fixed charges (₹)'],
  ['taxes', 'Taxes & duties (₹)'],
  ['sanctioned_load', 'Sanctioned load (kW)'],
  ['previous_reading', 'Previous meter reading'],
  ['current_reading', 'Current meter reading'],
]
const TEXT_FIELDS = [
  ['utility', 'Utility / board name'],
  ['billing_month', 'Billing month (YYYY-MM)'],
  ['period_start', 'Period start (YYYY-MM-DD)'],
  ['period_end', 'Period end (YYYY-MM-DD)'],
]

// Dramatic step-by-step scanning labels — shown sequentially during Groq extraction
const SCAN_STEPS = [
  { label: 'Reading meter readings…', icon: '🔢' },
  { label: 'Extracting units consumed…', icon: '⚡' },
  { label: 'Identifying tariff slabs…', icon: '📊' },
  { label: 'Parsing charges & taxes…', icon: '🧾' },
  { label: 'Building your savings profile…', icon: '💡' },
]

const blankDraft = () => ({
  utility: '', billing_month: '', period_start: '', period_end: '',
  units_kwh: '', amount_total: '', energy_charges: '', fixed_charges: '',
  taxes: '', sanctioned_load: '', previous_reading: '', current_reading: '',
  slabs: [], image_url: null, image_path: null, raw_json: {}, _note: null,
})

export default function UploadPage() {
  const { navigate, setBillId, toast, billId } = useApp()
  const [state, setState] = useState('hero')
  const [preview, setPreview] = useState(null)
  const [draft, setDraft] = useState(blankDraft())
  const [error, setError] = useState(null)
  const [manual, setManual] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [scanStep, setScanStep] = useState(0)
  const [modelStatus, setModelStatus] = useState(null) // {ok, primary, models}
  const fileRef = useRef(null)
  const scanTimer = useRef(null)

  // Load model status badge on mount
  useEffect(() => {
    fetchModelStatus().then(setModelStatus)
  }, [])

  // Cycle through scan step labels while scanning
  useEffect(() => {
    if (state === 'scanning') {
      setScanStep(0)
      let i = 0
      scanTimer.current = setInterval(() => {
        i = (i + 1) % SCAN_STEPS.length
        setScanStep(i)
      }, 900)
    } else {
      clearInterval(scanTimer.current)
    }
    return () => clearInterval(scanTimer.current)
  }, [state])

  const handleFile = async (file) => {
    if (!file) return
    if (!/\.(jpe?g|png|webp)$/i.test(file.name)) {
      setError('Please upload a JPG, PNG or WebP photo of the bill.')
      return
    }
    setError(null)
    setPreview(URL.createObjectURL(file))
    setState('scanning')
    try {
      const d = await api.uploadBill(file)
      // Coerce null → '' so every controlled input has a string value.
      // Handles: null, undefined, 0 (Gruha Jyothi zero bill), negative values.
      const filled = { ...blankDraft() }
      const textKeys = ['utility', 'billing_month', 'period_start', 'period_end', 'image_url', 'image_path', '_note']
      const numKeys = ['units_kwh', 'amount_total', 'energy_charges', 'fixed_charges', 'taxes', 'sanctioned_load', 'previous_reading', 'current_reading']
      for (const k of textKeys) filled[k] = d[k] != null ? String(d[k]) : ''
      for (const k of numKeys) filled[k] = d[k] != null ? String(d[k]) : ''   // includes 0 and negatives
      filled.slabs = Array.isArray(d.slabs) ? d.slabs : []
      filled.raw_json = d.raw_json ?? {}
      // Track which fields were actually extracted (non-empty) so the form can highlight them
      filled._extracted = [...textKeys, ...numKeys].filter(k => filled[k] !== '')
      setDraft(filled)
      setManual(false)
      setState('review')
      toast('✅ Bill read successfully — review before analysis.')
    } catch (e) {
      if (e.message.includes("doesn't look like an electricity bill") || e.message.includes("not_electricity_bill")) {
        setError(e.message)
        setState('hero')
        return
      }
      setError(`${e.message} You can also enter the bill manually below.`)
      setDraft(blankDraft())
      setManual(true)
      setState('review')
    }
  }

  const startManual = () => {
    setDraft(blankDraft())
    setPreview(null)
    setManual(true)
    setState('review')
  }

  const setField = (k, v) => setDraft((d) => ({ ...d, [k]: v }))
  const setSlab = (i, k, v) => setDraft((d) => {
    const slabs = [...d.slabs]
    slabs[i] = { ...slabs[i], [k]: v === '' ? null : Number(v) }
    return { ...d, slabs }
  })
  const addSlab = () => setDraft((d) => ({ ...d, slabs: [...d.slabs, { from_units: null, to_units: null, rate: null, units_charged: null, amount: null }] }))
  const removeSlab = (i) => setDraft((d) => ({ ...d, slabs: d.slabs.filter((_, j) => j !== i) }))

  const confirm = async () => {
    const units = Number(draft.units_kwh)
    if (!units || units <= 0) {
      setError('Units consumed (kWh) is required — it powers every calculation.')
      return
    }
    setState('saving')
    setError(null)
    try {
      const payload = {
        utility: draft.utility || null,
        billing_month: draft.billing_month || null,
        period_start: draft.period_start || null,
        period_end: draft.period_end || null,
        units_kwh: units,
        previous_reading: numOrNull(draft.previous_reading),
        current_reading: numOrNull(draft.current_reading),
        amount_total: numOrNull(draft.amount_total),
        energy_charges: numOrNull(draft.energy_charges),
        fixed_charges: numOrNull(draft.fixed_charges),
        taxes: numOrNull(draft.taxes),
        sanctioned_load: numOrNull(draft.sanctioned_load),
        image_path: draft.image_path || null,
        raw_json: { extraction: draft, manual_entry: manual },
        slabs: (draft.slabs || []).map((s) => ({
          from_units: numOrNull(s.from_units), to_units: numOrNull(s.to_units),
          units_charged: numOrNull(s.units_charged), rate: numOrNull(s.rate), amount: numOrNull(s.amount),
        })),
      }
      const { id } = await api.saveBill(payload)
      setBillId(id)
      toast('🚀 Analysis ready — opening your dashboard…')
      navigate('dashboard')
    } catch (e) {
      setError(e.message)
      setState('review')
    }
  }

  return (
    <div className="space-y-10">
      {/* ── Hero pitch card ── */}
      <section className="card relative overflow-hidden p-8 sm:p-12 animate-fadeUp">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-gradient-to-br from-eco-400/25 to-tealx-400/20 blur-3xl animate-pulseGlow" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-10 bottom-0 h-48 w-48 rounded-full bg-gradient-to-br from-amberx-400/15 to-eco-400/10 blur-2xl" aria-hidden="true" />

        <p className="chip bg-amberx-400/20 text-amber-700 dark:text-amber-300 font-bold mb-4">🌱 24h sustainability hackathon build</p>

        {/* Model status badge */}
        {modelStatus && (
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-eco-500/30 bg-eco-50/80 dark:bg-eco-400/10 px-3 py-1.5 text-xs font-semibold text-eco-700 dark:text-eco-300">
            <span className={`h-2 w-2 rounded-full ${modelStatus.ok ? 'bg-eco-500 animate-pulseGlow' : 'bg-rose-500'}`} aria-hidden="true" />
            {modelStatus.ok
              ? <>Vision: <span className="font-mono">{modelStatus.primary?.split('/').pop()}</span> · {modelStatus.models?.length} model{modelStatus.models?.length !== 1 ? 's' : ''} available</>
              : 'Vision offline — manual entry available'}
          </div>
        )}

        <h1 className="max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight text-slate-900 dark:text-white sm:text-5xl">
          Your bill tells you{' '}
          <span className="text-eco-600 dark:text-eco-300">what you owe</span>,
          not <em>why</em> — and not what to do about it.
          <span className="block mt-2 text-transparent bg-clip-text bg-gradient-to-r from-eco-500 to-tealx-400">
            WattWise does.
          </span>
        </h1>

        <p className="mt-5 max-w-2xl text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
          Snap a photo of your electricity bill. WattWise reads the slab table, identifies your marginal unit cost,
          and gives you <strong>specific actions priced in rupees and kg CO₂ per month</strong> — computed from your real units, never guessed.
        </p>

        <div className="mt-7 flex flex-wrap gap-3">
          <button className="btn-primary text-base px-8 py-4 shadow-xl shadow-eco-600/30" onClick={() => fileRef.current?.click()}>
            📷 Upload your bill now
          </button>
          <button className="btn-ghost text-base" onClick={startManual}>✍️ Enter manually</button>
        </div>

        <div className="mt-8 grid grid-cols-3 gap-4 max-w-lg">
          <HeroStat value={86} label="avg ₹/month recoverable*" />
          <HeroStat value={70} suffix=" kg" label="avg CO₂/month avoidable*" />
          <HeroStat value={0.82} suffix=" kg/kWh" label="India grid factor" />
        </div>
        <p className="mt-3 text-[11px] text-slate-400 dark:text-slate-500">*Computed by WattWise's slab-aware engine on typical 300–450 kWh Indian domestic bills.</p>
      </section>

      {/* ── Drop zone ── */}
      <Section title="Read your bill" hint="JPG/PNG/WebP · up to 8 MB · phone photos work fine">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files?.[0]) }}
          className={`relative flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed p-10 text-center transition-all duration-300
            ${dragging ? 'border-eco-500 bg-eco-50/80 dark:bg-eco-400/10 scale-[1.02]' : 'border-eco-600/40 dark:border-white/15 bg-white/60 dark:bg-white/5'}
            ${state === 'scanning' ? 'border-eco-500 bg-eco-50/60 dark:bg-eco-400/8' : ''}`}
        >
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
            onChange={(e) => handleFile(e.target.files?.[0])} aria-label="Upload bill image" />

          {state !== 'scanning' && (
            <>
              <div className="text-5xl drop-shadow-sm" aria-hidden="true">🧾</div>
              <p className="font-semibold text-slate-700 dark:text-slate-200 text-lg">Drag &amp; drop your bill photo, or</p>
              <button className="btn-primary text-base px-8 py-3.5" onClick={() => fileRef.current?.click()}>
                Choose a photo
              </button>
              <p className="text-xs text-slate-400">BESCOM, MSEDCL, TNEB, KSEB and all Indian state boards work</p>
            </>
          )}
        </div>

        {/* ── Dramatic scan animation ── */}
        {state === 'scanning' && preview && (
          <div className="mt-6 flex flex-col items-center gap-5 animate-fadeUp">
            {/* Bill preview with scan line */}
            <div className="relative overflow-hidden rounded-2xl shadow-2xl max-w-xs w-full"
              style={{ border: '3px solid', borderColor: '#22c58a', boxShadow: '0 0 40px rgba(34,197,138,0.4)' }}>
              <img src={preview} alt="Bill being scanned by AI" className="w-full object-contain max-h-96" />
              {/* animated scan line */}
              <div className="scanline" aria-hidden="true" />
              {/* green corner indicators */}
              {[['top-1 left-1','rounded-tl'],['top-1 right-1','rounded-tr'],['bottom-1 left-1','rounded-bl'],['bottom-1 right-1','rounded-br']].map(([pos,r]) => (
                <div key={pos} className={`absolute ${pos} h-5 w-5 border-2 border-eco-400 ${r} animate-pulseGlow`} aria-hidden="true" />
              ))}
            </div>

            {/* Step label */}
            <div className="flex items-center gap-3 rounded-2xl border border-eco-500/40 bg-eco-50/80 dark:bg-eco-400/10 px-6 py-4 shadow-lg">
              <span className="text-2xl animate-pulseGlow" aria-hidden="true">{SCAN_STEPS[scanStep].icon}</span>
              <div>
                <p className="font-display text-sm font-bold text-slate-900 dark:text-white">{SCAN_STEPS[scanStep].label}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Powered by {modelStatus?.primary?.split('/').pop() || 'Llama 4 Vision'} on Groq
                </p>
              </div>
              <Spinner className="w-5 h-5 text-eco-500 ml-2" />
            </div>

            {/* Progress dots */}
            <div className="flex gap-2" aria-hidden="true">
              {SCAN_STEPS.map((_, i) => (
                <div key={i} className={`h-2 rounded-full transition-all duration-500 ${i === scanStep ? 'w-8 bg-eco-500' : 'w-2 bg-slate-300 dark:bg-white/20'}`} />
              ))}
            </div>
          </div>
        )}

        {error && <div className="mt-4"><Banner kind="error">{error}</Banner></div>}
        {!error && state === 'review' && (
          <div className="mt-4 space-y-3">
            {!manual && draft._extracted?.length > 0 && (
              <Banner kind="info">
                ✅ <strong>{draft._extracted.length} field{draft._extracted.length !== 1 ? 's' : ''} extracted</strong> from your bill (highlighted in green).
                Review and correct anything that looks wrong — then click Analyze.
              </Banner>
            )}
            {!manual && (!draft._extracted || draft._extracted.length === 0) && (
              <Banner kind="warn">
                The vision model returned empty fields. Check your photo quality or fill in the values manually below.
              </Banner>
            )}
            {manual && (
              <Banner kind="info">
                Fill in the values from your bill. Only <strong>Units consumed (kWh)</strong> is required — everything else improves accuracy.
              </Banner>
            )}
            {draft._note && <Banner kind="warn">{draft._note}</Banner>}
          </div>
        )}
      </Section>

      {/* ── Review form ── */}
      {state === 'review' && (
        <Section
          title={manual ? 'Manual bill entry' : `✅ Review extracted bill${draft._extracted?.length ? ` · ${draft._extracted.length} fields found` : ''}`}
          hint="Every rupee and CO₂ figure on your dashboard flows from these values."
          right={
            <div className="flex flex-wrap gap-2">
              {!manual && <button className="btn-ghost" onClick={() => fileRef.current?.click()}>🔄 Re-read photo</button>}
              <button className="btn-primary" onClick={confirm} disabled={state === 'saving'}>
                {state === 'saving' ? <Spinner /> : '🚀'} Analyze &amp; open dashboard →
              </button>
            </div>
          }
        >
          <div className="card p-6 space-y-6">
            {preview && (
              <div className="flex justify-center">
                <img src={preview} alt="Your uploaded bill" className="max-h-64 rounded-xl border border-eco-500/30 object-contain shadow-lg" />
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {TEXT_FIELDS.map(([k, label]) => {
                const extracted = draft._extracted?.includes(k)
                return (
                  <div key={k}>
                    <label className="label flex items-center gap-1.5" htmlFor={`f-${k}`}>
                      {label}
                      {extracted && <span className="text-eco-500 text-xs" title="Extracted from bill">✓</span>}
                    </label>
                    <input id={`f-${k}`} className={`input ${extracted ? 'input-extracted' : ''}`}
                      value={draft[k] ?? ''}
                      placeholder={k === 'billing_month' ? 'e.g. 2026-11' : k === 'period_start' || k === 'period_end' ? 'YYYY-MM-DD' : ''}
                      onChange={(e) => setField(k, e.target.value)} />
                  </div>
                )
              })}
              {NUM_FIELDS.map(([k, label]) => {
                const extracted = draft._extracted?.includes(k)
                return (
                  <div key={k}>
                    <label className="label flex items-center gap-1.5" htmlFor={`f-${k}`}>
                      {label}
                      {extracted && <span className="text-eco-500 text-xs" title="Extracted from bill">✓</span>}
                    </label>
                    <input id={`f-${k}`} className={`input ${extracted ? 'input-extracted' : ''}`}
                      type="number" step="any" inputMode="decimal"
                      value={draft[k] ?? ''}
                      onChange={(e) => setField(k, e.target.value)} />
                  </div>
                )
              })}
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-slate-800 dark:text-slate-100">Slab / telescopic rates printed on the bill</h3>
                <button className="btn-ghost !py-1.5" onClick={addSlab}>+ Add slab</button>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Leave the last slab's "to units" empty for the open-ended top slab. Empty table → the stored tariff for this utility is used.
              </p>

              {/* Detect a virtual flat-rate slab (BESCOM-style): one row, from=0, to=null */}
              {draft.slabs?.length === 1 && draft.slabs[0].from_units == 0 && !draft.slabs[0].to_units ? (
                <div className="mt-3 rounded-2xl border border-eco-300/40 dark:border-eco-400/20 bg-eco-50/70 dark:bg-eco-400/8 px-4 py-3 text-sm text-slate-600 dark:text-slate-300 flex items-center gap-3">
                  <span className="text-xl" aria-hidden="true">📊</span>
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      Flat-rate tariff detected — ₹{Number(draft.slabs[0].rate || 0).toFixed(2)}/unit
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      This bill (BESCOM LT1) uses a single flat rate. No telescopic slab table was printed.
                      The rate was derived from your energy charges ÷ units. You can add slabs manually if needed.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-wider text-slate-400">
                        <th className="p-2">From units</th><th className="p-2">To units</th><th className="p-2">Units charged</th>
                        <th className="p-2">Rate ₹/unit</th><th className="p-2">Amount ₹</th><th className="p-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {(draft.slabs || []).map((s, i) => (
                        <tr key={i} className="border-t border-slate-200/70 dark:border-white/10">
                          {['from_units', 'to_units', 'units_charged', 'rate', 'amount'].map((k) => (
                            <td key={k} className="p-1">
                              <input className="input !px-2 !py-1" type="number" step="any" aria-label={`Slab ${i + 1} ${k}`}
                                value={s[k] ?? ''} onChange={(e) => setSlab(i, k, e.target.value)} />
                            </td>
                          ))}
                          <td className="p-1">
                            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => removeSlab(i)}>✕</button>
                          </td>
                        </tr>
                      ))}
                      {(!draft.slabs || !draft.slabs.length) && (
                        <tr><td colSpan={6} className="p-3 text-sm text-slate-500 dark:text-slate-400">
                          No slab rows — the stored tariff for this utility will be used.
                        </td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </Section>
      )}

      {billId && state === 'hero' && (
        <button className="btn-ghost" onClick={() => navigate('dashboard')}>← Back to my current dashboard</button>
      )}
    </div>
  )
}

function numOrNull(v) {
  if (v === '' || v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function HeroStat({ value, suffix = '', label }) {
  return (
    <div className="rounded-2xl bg-white/60 dark:bg-white/5 border border-white/50 dark:border-white/10 px-4 py-3">
      <div className="font-display text-2xl font-extrabold text-eco-600 dark:text-eco-300">
        <CountUp value={value} format={(v) => (value < 1 ? v.toFixed(2) : Math.round(v).toLocaleString('en-IN'))} />{suffix}
      </div>
      <div className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</div>
    </div>
  )
}
