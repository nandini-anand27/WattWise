import React, { useEffect, useState } from 'react'
import { api } from '../api.js'
import { Spinner } from './ui.jsx'

export default function BillExplain({ billId }) {
  const [text, setText] = useState(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)

  const load = async () => {
    if (text || loading) return
    setLoading(true)
    try {
      const res = await api.explainBill(billId)
      setText(res.explanation || null)
    } catch { setText(null) } finally { setLoading(false) }
  }

  useEffect(() => {
    if (billId) { setOpen(true); load() }
  }, [billId])

  if (!open) return null

  return (
    <div className="card p-5 animate-fadeUp">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="font-display font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <span aria-hidden="true">💬</span> Plain-English explanation
        </h3>
        {loading && <Spinner className="w-4 h-4 text-eco-500" />}
      </div>
      {loading && !text && (
        <div className="space-y-2">
          <div className="skeleton h-3 w-full" />
          <div className="skeleton h-3 w-5/6" />
          <div className="skeleton h-3 w-4/6" />
        </div>
      )}
      {text && (
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{text}</p>
      )}
    </div>
  )
}
