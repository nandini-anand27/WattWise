import React, { useEffect, useState, createContext, useContext } from 'react'
import { api } from './api.js'
import LandingPage from './pages/Landing.jsx'
import AuthPage from './pages/Auth.jsx'
import UploadPage from './pages/Upload.jsx'
import DashboardPage from './pages/Dashboard.jsx'
import HistoryPage from './pages/History.jsx'
import SimulatorPage from './pages/Simulator.jsx'
import AppliancesPage from './pages/Appliances.jsx'
import SettingsPage from './pages/Settings.jsx'
import PitchPage from './pages/Pitch.jsx'
import LeaderboardPage from './pages/Leaderboard.jsx'

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

const NAV = [
  { id: 'pitch',       label: 'Pitch',        icon: '🎯' },
  { id: 'upload',      label: 'Upload',       icon: '📸' },
  { id: 'dashboard',   label: 'Dashboard',    icon: '📊' },
  { id: 'history',     label: 'History',      icon: '📈' },
  { id: 'simulator',   label: 'Simulator',    icon: '🎛️' },
  { id: 'appliances',  label: 'Appliances',   icon: '🔌' },
  { id: 'leaderboard', label: 'Leaderboard',  icon: '🏆' },
  { id: 'settings',    label: 'Settings',     icon: '⚙️' },
]

export default function App() {
  const [route, setRoute] = useState(() => decodeURIComponent(window.location.hash.replace(/^#\/?/, '')) || 'landing')
  const [theme, setTheme] = useState(() => localStorage.getItem('ww-theme') || 'light')
  const [billId, setBillId] = useState(() => localStorage.getItem('ww-bill-id') || null)
  const [toast, setToast] = useState(null)
  const [navOpen, setNavOpen] = useState(false)
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('ww-user') || 'null') } catch { return null }
  })

  // ── Hash routing ──
  useEffect(() => {
    const onChange = () => setRoute(decodeURIComponent(window.location.hash.replace(/^#\/?/, '')) || 'pitch')
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  // ── Theme ──
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    localStorage.setItem('ww-theme', theme)
  }, [theme])

  // ── Persist last bill id ──
  useEffect(() => { if (billId) localStorage.setItem('ww-bill-id', billId) }, [billId])

  // ── Toast auto-dismiss ──
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(t)
  }, [toast])

  // ── Auto-seed sample data on first load so History is never empty on stage ──
  useEffect(() => {
    ;(async () => {
      try {
        const bills = await api.listBills()
        if (!bills.length) {
          await api.sampleData(false)
          // Silently seeds; user will see it when they open History
        }
      } catch { /* non-fatal — if the backend isn't up yet just skip */ }
    })()
  }, [])

  const navigate = (r) => { window.location.hash = `/${r}`; setNavOpen(false) }

  const signOut = () => {
    localStorage.removeItem('ww-token')
    localStorage.removeItem('ww-user')
    setUser(null)
    navigate('landing')
  }

  const ctx = {
    navigate,
    billId,
    setBillId,
    theme,
    toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
    toast: (message, kind = 'ok') => setToast({ message, kind }),
    user,
    setUser,
    signOut,
  }

  const page = (() => {
    switch (route.split('?')[0]) {
      case 'landing':    return <LandingPage />
      case 'signin':     return <AuthPage mode="signin" />
      case 'signup':     return <AuthPage mode="signup" />
      case 'pitch':      return <PitchPage />
      case 'upload':     return <UploadPage />
      case 'dashboard':  return <DashboardPage />
      case 'history':    return <HistoryPage />
      case 'simulator':  return <SimulatorPage />
      case 'appliances': return <AppliancesPage />
      case 'leaderboard': return <LeaderboardPage />
      case 'settings':   return <SettingsPage />
      default:           return <LandingPage />
    }
  })()

  // Landing, sign-in and sign-up are full-screen — no sidebar
  const isFullScreen = ['landing', 'signin', 'signup'].includes(route.split('?')[0])

  return (
    <Ctx.Provider value={ctx}>
      {isFullScreen ? (
        <div className="min-h-screen">{page}</div>
      ) : (
      <div className="min-h-screen flex">
        {/* ── Sidebar ── */}
        <aside
          className={`${navOpen ? 'flex' : 'hidden'} md:flex fixed md:static inset-0 z-40 md:z-auto bg-black/30 md:bg-transparent p-4 md:p-0`}
          role="navigation" aria-label="Main navigation">
          <nav className="card flex w-64 max-w-[80vw] flex-col gap-1 p-4 h-full overflow-y-auto animate-popIn md:rounded-none md:border-y-0 md:border-l-0">
            {/* Logo */}
            <div className="flex items-center gap-3 px-2 py-3 mb-2">
              <div className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-eco-500 to-tealx-500 text-xl shadow-lg shadow-eco-600/30" aria-hidden="true">⚡</div>
              <div>
                <div className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">WattWise</div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-eco-600 dark:text-eco-300">Bill → Action</div>
              </div>
            </div>

            {NAV.map((n) => (
              <button
                key={n.id}
                onClick={() => navigate(n.id)}
                aria-current={route.startsWith(n.id) ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-semibold transition-all
                  ${route.startsWith(n.id)
                    ? 'bg-gradient-to-r from-eco-600/90 to-tealx-500/90 text-white shadow-md shadow-eco-600/25'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-eco-50 dark:hover:bg-white/10'}`}
              >
                <span aria-hidden="true">{n.icon}</span>{n.label}
              </button>
            ))}

            <div className="mt-auto space-y-2 px-1 pb-1 pt-4">
              {/* User card */}
              {user ? (
                <div className="rounded-2xl border border-eco-500/20 bg-eco-50/60 dark:bg-eco-400/8 px-3 py-3 mb-2">
                  <div className="flex items-center gap-2">
                    <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-eco-500 to-tealx-500 text-sm font-bold text-white">
                      {user.name?.[0]?.toUpperCase() || '?'}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{user.name}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
                    </div>
                  </div>
                  <button className="mt-2 w-full rounded-xl border border-slate-200/70 dark:border-white/10 py-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-300 transition-colors"
                    onClick={signOut}>Sign out</button>
                </div>
              ) : (
                <div className="flex gap-2 mb-2">
                  <button className="btn-ghost flex-1 !text-xs" onClick={() => navigate('signin')}>Sign in</button>
                  <button className="btn-primary flex-1 !text-xs" onClick={() => navigate('signup')}>Sign up</button>
                </div>
              )}
              <button className="btn-ghost w-full justify-center" onClick={ctx.toggleTheme} aria-label="Toggle dark mode">
                {theme === 'dark' ? '☀️ Light mode' : '🌙 Dark mode'}
              </button>
              <p className="text-[10px] leading-relaxed text-slate-400 dark:text-slate-500 text-center">
                CO₂ · 0.82 kg/kWh (India grid) · all savings computed by the slab engine from real units
              </p>
            </div>
          </nav>
        </aside>

        {/* ── Main content ── */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile header */}
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-white/40 dark:border-white/10 bg-white/70 dark:bg-[#07110e]/70 px-4 py-3 backdrop-blur-xl md:hidden">
            <button className="btn-ghost" onClick={() => setNavOpen(!navOpen)} aria-label="Toggle menu">☰</button>
            <button onClick={() => navigate('pitch')} className="font-display font-extrabold text-slate-900 dark:text-white">⚡ WattWise</button>
            <button className="btn-ghost" onClick={ctx.toggleTheme} aria-label="Toggle dark mode">{theme === 'dark' ? '☀️' : '🌙'}</button>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-10">{page}</main>

          <footer className="px-6 py-3 text-center text-xs text-slate-400 dark:text-slate-500">
            WattWise — your bill tells you what you owe, not why, and not what to do about it.
          </footer>
        </div>

        {/* ── Toast ── */}
        {toast && (
          <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 animate-popIn" role="status">
            <div className={`rounded-2xl px-5 py-3 text-sm font-semibold text-white shadow-2xl
              ${toast.kind === 'err' ? 'bg-rose-600' : 'bg-gradient-to-r from-eco-600 to-tealx-500'}`}>
              {toast.message}
            </div>
          </div>
        )}
      </div>
      )}
    </Ctx.Provider>
  )
}

export function useAppliances() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const refresh = async () => {
    setLoading(true)
    try { setData(await api.getAppliances()) } finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, [])
  return { data, loading, refresh }
}
