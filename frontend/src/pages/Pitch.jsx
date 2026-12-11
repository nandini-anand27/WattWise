import React, { useEffect, useState } from 'react'
import { useApp } from '../App.jsx'

// Animated word-by-word reveal for the pitch line
function AnimatedPitch() {
  const words = [
    { text: 'Your bill tells you', cls: 'text-white/70' },
    { text: 'what you owe,', cls: 'text-white' },
    { text: 'not why —', cls: 'text-white/70' },
    { text: 'and not what to do about it.', cls: 'text-white/70' },
  ]
  const [visible, setVisible] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setVisible((v) => Math.min(v + 1, words.length)), 700)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="space-y-3">
      {words.map((w, i) => (
        <div key={i}
          className={`font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-tight tracking-tight transition-all duration-700 ${w.cls}
            ${i < visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}
          style={{ transitionDelay: `${i * 80}ms` }}>
          {w.text}
        </div>
      ))}
      {visible >= words.length && (
        <div className="mt-6 font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-tight animate-fadeUp"
          style={{ animationDelay: '0.2s' }}>
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-eco-300 via-tealx-300 to-amberx-300">
            WattWise does.
          </span>
        </div>
      )}
    </div>
  )
}

// Floating stat pill
function FloatStat({ icon, value, label, delay }) {
  return (
    <div className="animate-fadeUp rounded-2xl border border-white/20 bg-white/10 backdrop-blur-xl px-5 py-4 text-center"
      style={{ animationDelay: delay }}>
      <div className="text-2xl mb-1" aria-hidden="true">{icon}</div>
      <div className="font-display text-2xl font-extrabold text-white">{value}</div>
      <div className="text-xs font-semibold uppercase tracking-widest text-white/60 mt-1">{label}</div>
    </div>
  )
}

export default function PitchPage() {
  const { navigate } = useApp()
  const [started, setStarted] = useState(false)
  useEffect(() => { const t = setTimeout(() => setStarted(true), 100); return () => clearTimeout(t) }, [])

  return (
    <div className="relative -mx-4 -my-6 sm:-mx-6 lg:-mx-10 min-h-[calc(100vh-80px)] flex flex-col overflow-hidden"
      style={{ background: 'linear-gradient(135deg, #04241c 0%, #0d9488 40%, #16a06d 70%, #1e3a2f 100%)' }}>

      {/* Background blobs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-tealx-400/20 blur-3xl animate-pulseGlow" />
        <div className="absolute top-1/2 -left-24 h-72 w-72 rounded-full bg-eco-400/20 blur-3xl animate-pulseGlow" style={{ animationDelay: '1.2s' }} />
        <div className="absolute -bottom-20 right-1/3 h-64 w-64 rounded-full bg-amberx-400/15 blur-3xl animate-pulseGlow" style={{ animationDelay: '2.4s' }} />
        {/* Grid pattern */}
        <svg className="absolute inset-0 w-full h-full opacity-[0.04]" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="white" strokeWidth="1"/>
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
        </svg>
      </div>

      {/* Content */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">

        {/* Logo */}
        <div className={`flex items-center gap-4 mb-12 transition-all duration-700 ${started ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4'}`}>
          <div className="grid h-16 w-16 place-items-center rounded-3xl bg-white/15 backdrop-blur-xl text-4xl shadow-2xl border border-white/20" aria-hidden="true">⚡</div>
          <div className="text-left">
            <div className="font-display text-4xl font-extrabold text-white tracking-tight">WattWise</div>
            <div className="text-sm font-bold uppercase tracking-[0.3em] text-eco-300">Bill → Action</div>
          </div>
        </div>

        {/* Main pitch line */}
        <div className="max-w-4xl w-full mb-10">
          <AnimatedPitch />
        </div>

        {/* Sub-line */}
        <p className="max-w-2xl text-lg text-white/70 mb-12 leading-relaxed animate-fadeUp" style={{ animationDelay: '3.2s' }}>
          A photo of your bill. Real slab-aware math. Specific actions in rupees and kg CO₂ per month.
          <br />No guessing. No generic advice. Personalised to <em>your</em> units.
        </p>

        {/* Stats row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 max-w-2xl w-full mb-14">
          <FloatStat icon="💰" value="₹86+" label="avg saved/month" delay="3.4s" />
          <FloatStat icon="🌍" value="70 kg" label="CO₂ avoidable/month" delay="3.6s" />
          <FloatStat icon="📊" value="Slab-aware" label="tariff engine" delay="3.8s" />
          <FloatStat icon="📸" value="One photo" label="that's all it takes" delay="4.0s" />
        </div>

        {/* CTA */}
        <div className="flex flex-wrap gap-4 justify-center animate-fadeUp" style={{ animationDelay: '4.2s' }}>
          <button
            className="rounded-2xl px-10 py-5 font-display text-lg font-extrabold text-white shadow-2xl shadow-eco-900/40 cursor-pointer border border-white/20 backdrop-blur-xl transition-all hover:scale-105 active:scale-95"
            style={{ background: 'linear-gradient(135deg, #22c58a, #14b8a6)' }}
            onClick={() => navigate('upload')}>
            📷 Upload a bill
          </button>
          <button
            className="rounded-2xl border border-white/30 bg-white/10 backdrop-blur-xl px-8 py-5 font-display text-lg font-extrabold text-white cursor-pointer transition-all hover:bg-white/20 hover:scale-105 active:scale-95"
            onClick={() => navigate('dashboard')}>
            📊 See dashboard
          </button>
        </div>

        {/* Hackathon badge */}
        <div className="mt-16 animate-fadeUp" style={{ animationDelay: '4.6s' }}>
          <span className="rounded-full border border-amberx-400/50 bg-amberx-400/10 px-5 py-2 text-xs font-bold uppercase tracking-widest text-amberx-300">
            🏆 24h sustainability hackathon · BESCOM-aware · India grid CO₂ factor · Groq Llama 4 Vision
          </span>
        </div>
      </div>
    </div>
  )
}
