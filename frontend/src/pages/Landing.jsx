import React, { useEffect, useState } from 'react'
import { useApp } from '../App.jsx'

function AnimWord({ word, delay }) {
  const [show, setShow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setShow(true), delay); return () => clearTimeout(t) }, [delay])
  return (
    <span className={`inline-block transition-all duration-700 ${show ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
      {word}{' '}
    </span>
  )
}

const FEATURES = [
  { icon: '📸', title: 'Upload any bill', body: 'Photo of your BESCOM, MSEDCL, TNEB or any Indian electricity bill. The AI reads it in seconds — Kannada, English, bilingual, all work.' },
  { icon: '📊', title: 'Slab-aware math', body: 'Your savings are computed by a tariff slab engine, not guessed. Every rupee figure reflects exactly which slab you are in and which slab reduction targets first.' },
  { icon: '💡', title: 'Specific actions', body: 'Not "use less electricity." Instead: "Set your AC to 24°C — saves ₹366 and 39 kg CO₂ this month." Priced in rupees. Dated to this month.' },
  { icon: '🎛️', title: 'What-if simulator', body: 'Drag an AC temperature slider from 20°C to 26°C and watch the next bill drop live. Every tick reruns the slab engine on your real tariff.' },
  { icon: '📈', title: 'Trend & forecast', body: 'Upload 12 months of bills and see the summer AC peak, the biggest jump and its likely reason, and a prediction for next month.' },
  { icon: '🏆', title: 'Hostel leaderboard', body: 'Enter room-by-room units and see which room improved the most. Perfect for hostels, PGs and campus sustainability challenges.' },
]

const STEPS = [
  { n: '01', title: 'Snap a photo', body: 'Take a photo of your electricity bill — the whole thing, slightly angled is fine.' },
  { n: '02', title: 'AI reads it', body: 'Groq Llama 4 vision reads every field: units, charges, slab rates, billing month.' },
  { n: '03', title: 'Review values', body: 'Green fields = extracted. Edit anything that looks off. Only units consumed is required.' },
  { n: '04', title: 'Get your plan', body: 'Your dashboard shows exact rupees and kg CO₂ you can save, ranked by impact.' },
]

export default function LandingPage() {
  const { navigate } = useApp()

  return (
    <div className="min-h-screen -mx-4 -my-6 sm:-mx-6 lg:-mx-10">

      {/* ── Nav bar ── */}
      <header className="sticky top-0 z-40 border-b border-white/20 bg-white/80 dark:bg-[#07110e]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <button onClick={() => navigate('landing')} className="flex items-center gap-2 font-display text-xl font-extrabold text-slate-900 dark:text-white">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-eco-500 to-tealx-500 text-sm">⚡</span>
            WattWise
          </button>
          <div className="flex items-center gap-2">
            <button className="btn-ghost" onClick={() => navigate('signin')}>Sign in</button>
            <button className="btn-primary" onClick={() => navigate('signup')}>Get started free</button>
          </div>
        </div>
      </header>

      {/* ── Hero ── */}
      <section className="relative overflow-hidden px-6 py-24 text-center"
        style={{ background: 'linear-gradient(135deg, #04241c 0%, #0d6b52 50%, #14b8a6 100%)' }}>
        {/* bg blobs */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-tealx-400/20 blur-3xl" />
          <div className="absolute bottom-0 right-1/4 h-72 w-72 rounded-full bg-amberx-400/15 blur-3xl" />
          <svg className="absolute inset-0 w-full h-full opacity-[0.04]" xmlns="http://www.w3.org/2000/svg">
            <defs><pattern id="lg" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="white" strokeWidth="1"/>
            </pattern></defs>
            <rect width="100%" height="100%" fill="url(#lg)" />
          </svg>
        </div>

        <div className="relative z-10 mx-auto max-w-4xl">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-widest text-eco-200">
            🌱 24-hour sustainability hackathon build
          </div>
          <h1 className="font-display text-5xl font-extrabold leading-tight tracking-tight text-white sm:text-6xl lg:text-7xl">
            {['Your', 'bill', 'tells', 'you'].map((w, i) => <AnimWord key={w} word={w} delay={i * 120} />)}
            <span className="block text-eco-300">
              {['what', 'you', 'owe.'].map((w, i) => <AnimWord key={w} word={w} delay={500 + i * 120} />)}
            </span>
            <span className="block mt-2 text-white/60 text-4xl sm:text-5xl">
              {['Not', 'why.', 'Not', 'what', 'to', 'do.'].map((w, i) => <AnimWord key={w+i} word={w} delay={1000 + i * 100} />)}
            </span>
          </h1>
          <p className="mx-auto mt-8 max-w-2xl text-xl text-white/70 leading-relaxed">
            WattWise turns a photo of your electricity bill into <strong className="text-white">specific actions priced in rupees and kg CO₂</strong> — computed from your real slab tariff, never guessed.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <button
              className="rounded-2xl px-10 py-5 font-display text-lg font-extrabold text-white shadow-2xl cursor-pointer transition-all hover:scale-105 active:scale-95"
              style={{ background: 'linear-gradient(135deg, #22c58a, #14b8a6)' }}
              onClick={() => navigate('signup')}>
              Upload your first bill →
            </button>
            <button className="rounded-2xl border border-white/30 bg-white/10 px-8 py-5 font-display text-lg font-extrabold text-white cursor-pointer hover:bg-white/20 transition-all"
              onClick={() => navigate('signin')}>
              Sign in
            </button>
          </div>

          {/* Social proof numbers */}
          <div className="mx-auto mt-14 grid max-w-lg grid-cols-3 gap-6">
            {[
              { n: '₹86+', l: 'avg saved / month' },
              { n: '70 kg', l: 'CO₂ avoidable / month' },
              { n: '0.82', l: 'kg CO₂ per kWh (India grid)' },
            ].map(({ n, l }) => (
              <div key={l} className="rounded-2xl border border-white/15 bg-white/8 px-4 py-4 text-center">
                <div className="font-display text-2xl font-extrabold text-eco-300">{n}</div>
                <div className="mt-1 text-[11px] font-semibold uppercase tracking-widest text-white/50">{l}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="bg-white dark:bg-[#07110e] px-6 py-20">
        <div className="mx-auto max-w-5xl">
          <h2 className="text-center font-display text-4xl font-extrabold text-slate-900 dark:text-white mb-4">How it works</h2>
          <p className="text-center text-slate-500 dark:text-slate-400 mb-14">Four steps, under two minutes.</p>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s) => (
              <div key={s.n} className="card p-6 group hover:scale-[1.03] transition-transform duration-300">
                <div className="font-display text-5xl font-extrabold text-eco-500/20 group-hover:text-eco-500/40 transition-colors mb-3">{s.n}</div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-2">{s.title}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section className="px-6 py-20" style={{ background: 'linear-gradient(to bottom, #f0fdf7, #fff)' }}>
        <div className="mx-auto max-w-5xl dark:hidden">
          <h2 className="text-center font-display text-4xl font-extrabold text-slate-900 mb-4">Everything your bill never told you</h2>
          <p className="text-center text-slate-500 mb-14">Designed for Indian households, hostels and campus buildings.</p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="card card-hover p-6">
                <div className="text-3xl mb-3" aria-hidden="true">{f.icon}</div>
                <h3 className="font-display text-lg font-bold text-slate-900 mb-2">{f.title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="mx-auto max-w-5xl hidden dark:block">
          <h2 className="text-center font-display text-4xl font-extrabold text-white mb-4">Everything your bill never told you</h2>
          <p className="text-center text-slate-400 mb-14">Designed for Indian households, hostels and campus buildings.</p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="card card-hover p-6">
                <div className="text-3xl mb-3" aria-hidden="true">{f.icon}</div>
                <h3 className="font-display text-lg font-bold text-white mb-2">{f.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ── */}
      <section className="px-6 py-24 text-center" style={{ background: 'linear-gradient(135deg, #04241c, #16a06d)' }}>
        <div className="mx-auto max-w-2xl">
          <h2 className="font-display text-4xl font-extrabold text-white mb-4">Ready to decode your bill?</h2>
          <p className="text-white/70 mb-8 text-lg">Free. No credit card. Works with any Indian electricity bill.</p>
          <button
            className="rounded-2xl px-12 py-5 font-display text-xl font-extrabold text-white shadow-2xl cursor-pointer transition-all hover:scale-105 active:scale-95"
            style={{ background: 'linear-gradient(135deg, #22c58a, #14b8a6)' }}
            onClick={() => navigate('signup')}>
            Get started free →
          </button>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#07110e] px-6 py-8 text-center text-sm text-slate-400">
        <div className="font-display font-bold text-slate-700 dark:text-white mb-1">⚡ WattWise</div>
        Your bill tells you what you owe, not why, and not what to do about it. WattWise does.
        <div className="mt-3 text-xs">CO₂ factor: 0.82 kg/kWh (India grid average). All savings computed by the slab engine from real bill units — never guessed.</div>
      </footer>
    </div>
  )
}
