import React, { useState } from 'react'
import { api } from '../api.js'
import { useApp } from '../App.jsx'
import { Banner, Spinner } from '../components/ui.jsx'

// Shared auth page — mode='signin' or mode='signup'
export default function AuthPage({ mode = 'signin' }) {
  const { navigate, setUser, toast } = useApp()
  const isSignup = mode === 'signup'
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [showPass, setShowPass] = useState(false)

  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setError(null) }

  const submit = async (e) => {
    e.preventDefault()
    if (isSignup) {
      if (!form.name.trim()) return setError('Please enter your name.')
      if (form.password !== form.confirm) return setError('Passwords do not match.')
      if (form.password.length < 6) return setError('Password must be at least 6 characters.')
    }
    setLoading(true); setError(null)
    try {
      const payload = isSignup
        ? { name: form.name.trim(), email: form.email.trim(), password: form.password }
        : { email: form.email.trim(), password: form.password }
      const res = isSignup ? await api.register(payload) : await api.login(payload)
      localStorage.setItem('ww-token', res.token)
      localStorage.setItem('ww-user', JSON.stringify(res.user))
      setUser(res.user)
      toast(`👋 Welcome${isSignup ? '' : ' back'}, ${res.user.name}!`)
      navigate('upload')
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen -mx-4 -my-6 sm:-mx-6 lg:-mx-10 flex flex-col"
      style={{ background: 'linear-gradient(135deg, #04241c 0%, #0d5240 50%, #14b8a6 100%)' }}>

      {/* Back to landing */}
      <div className="px-6 pt-6">
        <button onClick={() => navigate('landing')}
          className="flex items-center gap-2 font-display text-lg font-extrabold text-white/80 hover:text-white transition-colors">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-white/15">⚡</span>
          WattWise
        </button>
      </div>

      {/* Card */}
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md animate-popIn">
          <div className="rounded-3xl border border-white/15 bg-white/10 backdrop-blur-2xl p-8 shadow-2xl">

            {/* Header */}
            <div className="text-center mb-8">
              <div className="inline-grid h-16 w-16 place-items-center rounded-3xl bg-gradient-to-br from-eco-500 to-tealx-500 text-3xl shadow-xl shadow-eco-900/40 mb-4" aria-hidden="true">⚡</div>
              <h1 className="font-display text-3xl font-extrabold text-white">
                {isSignup ? 'Create your account' : 'Welcome back'}
              </h1>
              <p className="mt-2 text-white/60 text-sm">
                {isSignup ? 'Start decoding your electricity bills for free.' : 'Sign in to see your bill history and savings.'}
              </p>
            </div>

            <form onSubmit={submit} className="space-y-4" noValidate>
              {isSignup && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5" htmlFor="name">Your name</label>
                  <input id="name" type="text" autoComplete="name" required
                    className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-eco-400 transition"
                    placeholder="Ravi Kumar"
                    value={form.name} onChange={e => set('name', e.target.value)} />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5" htmlFor="email">Email address</label>
                <input id="email" type="email" autoComplete="email" required
                  className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-eco-400 transition"
                  placeholder="you@example.com"
                  value={form.email} onChange={e => set('email', e.target.value)} />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5" htmlFor="password">Password</label>
                <div className="relative">
                  <input id="password" type={showPass ? 'text' : 'password'} autoComplete={isSignup ? 'new-password' : 'current-password'} required
                    className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 pr-12 text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-eco-400 transition"
                    placeholder={isSignup ? 'At least 6 characters' : '••••••••'}
                    value={form.password} onChange={e => set('password', e.target.value)} />
                  <button type="button" onClick={() => setShowPass(s => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white/80 text-sm">
                    {showPass ? '🙈' : '👁️'}
                  </button>
                </div>
              </div>

              {isSignup && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5" htmlFor="confirm">Confirm password</label>
                  <input id="confirm" type={showPass ? 'text' : 'password'} autoComplete="new-password" required
                    className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-eco-400 transition"
                    placeholder="Repeat password"
                    value={form.confirm} onChange={e => set('confirm', e.target.value)} />
                </div>
              )}

              {error && (
                <div className="rounded-2xl border border-rose-400/40 bg-rose-500/15 px-4 py-3 text-sm font-semibold text-rose-200" role="alert">
                  {error}
                </div>
              )}

              <button type="submit" disabled={loading}
                className="w-full rounded-2xl py-4 font-display text-base font-extrabold text-white shadow-lg cursor-pointer transition-all hover:scale-[1.02] active:scale-[.98] disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2"
                style={{ background: 'linear-gradient(135deg, #22c58a, #14b8a6)' }}>
                {loading ? <Spinner className="w-5 h-5" /> : null}
                {loading ? 'Please wait…' : (isSignup ? 'Create account →' : 'Sign in →')}
              </button>
            </form>

            {/* Switch mode */}
            <p className="mt-6 text-center text-sm text-white/50">
              {isSignup ? 'Already have an account?' : "Don't have an account?"}
              {' '}
              <button className="font-bold text-eco-300 hover:text-eco-200 transition-colors"
                onClick={() => navigate(isSignup ? 'signin' : 'signup')}>
                {isSignup ? 'Sign in' : 'Sign up free'}
              </button>
            </p>

            {/* Demo shortcut */}
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-center">
              <p className="text-xs text-white/40 mb-2">Or try without an account</p>
              <button className="text-sm font-semibold text-eco-300 hover:text-eco-200 transition-colors"
                onClick={() => navigate('upload')}>
                Continue as guest →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
