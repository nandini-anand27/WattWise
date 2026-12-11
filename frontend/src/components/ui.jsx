import React, { useEffect, useRef, useState } from 'react'

// ---------- Count-up number (respects reduced motion) ----------
export function CountUp({ value, format = (v) => Math.round(v).toLocaleString('en-IN'), duration = 900 }) {
  const [display, setDisplay] = useState(0)
  const fromRef = useRef(0)
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    if (reduce) { setDisplay(value); return }
    const from = fromRef.current || 0
    const start = performance.now()
    let raf
    const tick = (t) => {
      const p = Math.min(1, (t - start) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      setDisplay(from + (value - from) * eased)
      if (p < 1) raf = requestAnimationFrame(tick)
      else fromRef.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  return <>{format(display)}</>
}

// ---------- Small building blocks ----------
export function Spinner({ className = 'w-5 h-5' }) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none" aria-label="loading">
      <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-90" d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}

export function Banner({ kind = 'error', children }) {
  const styles = {
    error: 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-300/60',
    warn: 'bg-amber-50 dark:bg-amber-400/10 text-amber-800 dark:text-amber-200 border-amber-300/60',
    info: 'bg-eco-50 dark:bg-eco-400/10 text-eco-800 dark:text-eco-200 border-eco-300/60',
  }
  return (
    <div role="alert" className={`rounded-2xl border px-4 py-3 text-sm font-medium ${styles[kind]}`}>
      {children}
    </div>
  )
}

export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}

export function EmptyState({ icon = '⚡', title, hint, action }) {
  return (
    <div className="card flex flex-col items-center justify-center gap-3 px-6 py-14 text-center animate-popIn">
      <div className="text-5xl drop-shadow" aria-hidden="true">{icon}</div>
      <h3 className="font-display text-lg font-bold text-slate-800 dark:text-slate-100">{title}</h3>
      {hint && <p className="max-w-md text-sm text-slate-500 dark:text-slate-400">{hint}</p>}
      {action}
    </div>
  )
}

export function Stat({ label, value, sub, accent = 'eco', icon }) {
  const accents = {
    eco: 'from-eco-600/15 to-tealx-500/10 text-eco-700 dark:text-eco-300',
    amber: 'from-amberx-400/20 to-amberx-500/10 text-amber-700 dark:text-amber-300',
    sky: 'from-sky-400/15 to-sky-500/10 text-sky-700 dark:text-sky-300',
  }
  return (
    <div className={`card card-hover p-5 bg-gradient-to-br ${accents[accent]}`}>
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider opacity-80">
        {icon && <span aria-hidden="true">{icon}</span>}{label}
      </div>
      <div className="mt-2 font-display text-2xl font-extrabold text-slate-900 dark:text-white">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sub}</div>}
    </div>
  )
}

export function Section({ title, hint, children, right }) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">{title}</h2>
          {hint && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  )
}

// Simple hash router: keeps deps light and works from file:// dev servers alike.
export function useHashRoute() {
  const [route, setRoute] = useState(() => window.location.hash.replace(/^#\/?/, '') || 'upload')
  useEffect(() => {
    const onChange = () => setRoute(window.location.hash.replace(/^#\/?/, '') || 'upload')
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const navigate = (r, extra = '') => { window.location.hash = `/${r}${extra}` }
  return [route.split('?')[0], navigate]
}
