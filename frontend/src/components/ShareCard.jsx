import React, { useRef, useState } from 'react'
import { fmt } from '../api.js'

// Pure HTML canvas card — no external deps.
// Renders a stylised "I can save ₹X and Y kg CO₂" card and lets the user
// download it as a PNG or share via native share sheet (mobile).
export default function ShareCard({ rupees, co2Kg, month, utility }) {
  const [open, setOpen] = useState(false)
  const canvasRef = useRef(null)
  const [generated, setGenerated] = useState(false)

  const draw = () => {
    const c = canvasRef.current
    if (!c) return
    const ctx = c.getContext('2d')
    const W = 1080, H = 1080
    c.width = W; c.height = H

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, W, H)
    bg.addColorStop(0, '#04241c')
    bg.addColorStop(0.5, '#0d6b52')
    bg.addColorStop(1, '#14b8a6')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)

    // Grid pattern
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'
    ctx.lineWidth = 1
    for (let x = 0; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke() }
    for (let y = 0; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke() }

    // Glow blobs
    const g1 = ctx.createRadialGradient(900, 100, 0, 900, 100, 400)
    g1.addColorStop(0, 'rgba(45,212,191,0.25)'); g1.addColorStop(1, 'transparent')
    ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H)
    const g2 = ctx.createRadialGradient(100, 900, 0, 100, 900, 350)
    g2.addColorStop(0, 'rgba(251,191,36,0.15)'); g2.addColorStop(1, 'transparent')
    ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H)

    // ⚡ icon circle
    ctx.fillStyle = 'rgba(255,255,255,0.12)'
    ctx.beginPath(); ctx.arc(540, 200, 70, 0, Math.PI * 2); ctx.fill()
    ctx.font = 'bold 72px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText('⚡', 540, 200)

    // WattWise
    ctx.font = 'bold 52px system-ui, sans-serif'
    ctx.fillStyle = '#86efc0'
    ctx.fillText('WattWise', 540, 300)

    // Main headline
    ctx.font = 'bold 56px system-ui, sans-serif'
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    ctx.fillText('I can save', 540, 420)

    // Big rupee number
    const rsText = `₹${Math.round(rupees).toLocaleString('en-IN')}/month`
    ctx.font = `bold ${rsText.length > 10 ? 90 : 110}px system-ui, sans-serif`
    const grad = ctx.createLinearGradient(200, 480, 880, 580)
    grad.addColorStop(0, '#22c58a'); grad.addColorStop(1, '#2dd4bf')
    ctx.fillStyle = grad
    ctx.fillText(rsText, 540, 530)

    // CO2 line
    ctx.font = 'bold 60px system-ui, sans-serif'
    ctx.fillStyle = '#fbbf24'
    ctx.fillText(`and ${Number(co2Kg).toFixed(1)} kg CO₂`, 540, 640)

    // Sub-line
    ctx.font = '34px system-ui, sans-serif'
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.fillText('every month', 540, 710)

    // Month + utility
    if (month || utility) {
      ctx.font = '28px system-ui, sans-serif'
      ctx.fillStyle = 'rgba(255,255,255,0.4)'
      ctx.fillText(`${utility || ''} · ${month || ''}`, 540, 790)
    }

    // Pitch line
    ctx.font = 'italic 26px system-ui, sans-serif'
    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.fillText('Your bill tells you what you owe — WattWise tells you what to do.', 540, 940)

    // wattwise.app watermark
    ctx.font = 'bold 22px system-ui, sans-serif'
    ctx.fillStyle = 'rgba(255,255,255,0.25)'
    ctx.fillText('wattwise · bills decoded', 540, 1020)

    setGenerated(true)
  }

  const download = () => {
    const c = canvasRef.current
    if (!c) return
    const a = document.createElement('a')
    a.download = `wattwise-savings-${month || 'card'}.png`
    a.href = c.toDataURL('image/png')
    a.click()
  }

  const share = async () => {
    const c = canvasRef.current
    if (!c) return
    try {
      c.toBlob(async (blob) => {
        const file = new File([blob], 'wattwise-savings.png', { type: 'image/png' })
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: 'My WattWise savings', text: `I can save ₹${Math.round(rupees)}/month and ${Number(co2Kg).toFixed(1)} kg CO₂ using WattWise!` })
        } else {
          download()
        }
      })
    } catch { download() }
  }

  const handleOpen = () => {
    setOpen(true)
    requestAnimationFrame(() => { requestAnimationFrame(draw) })
  }

  if (!rupees || rupees <= 0) return null

  return (
    <>
      <button className="btn-ghost gap-2" onClick={handleOpen} aria-label="Create shareable savings card">
        📲 Share my savings
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Shareable savings card">
          <div className="card w-full max-w-sm space-y-4 p-5 animate-popIn">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-slate-900 dark:text-white">Your savings card</h2>
              <button className="btn-ghost !px-2 !py-1" onClick={() => setOpen(false)} aria-label="Close">✕</button>
            </div>
            <canvas ref={canvasRef} className="w-full rounded-2xl border border-eco-500/30 shadow-xl" style={{ aspectRatio: '1/1' }} />
            {!generated && <p className="text-xs text-slate-500 text-center">Generating card…</p>}
            {generated && (
              <div className="flex gap-2">
                <button className="btn-primary flex-1" onClick={share}>📲 Share / Save</button>
                <button className="btn-ghost flex-1" onClick={download}>⬇️ Download PNG</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
