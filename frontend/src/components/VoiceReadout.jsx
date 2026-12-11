import React, { useState } from 'react'
import { fmt } from '../api.js'

// Uses the browser's built-in SpeechSynthesis API — zero API calls, works offline.
export default function VoiceReadout({ rupees, co2Kg, topActions = [], month }) {
  const [speaking, setSpeaking] = useState(false)

  const speak = () => {
    if (!window.speechSynthesis) return
    window.speechSynthesis.cancel()

    const top3 = topActions.slice(0, 3)
    const actionsText = top3.length
      ? top3.map((a, i) => `${i + 1}: ${a.action}, saving rupees ${Math.round(a.rupees_saved)} per month.`).join(' ')
      : ''

    const script = [
      `Your ${month || 'latest'} electricity bill analysis is ready.`,
      `You can save rupees ${Math.round(rupees)} and ${Number(co2Kg).toFixed(1)} kilograms of CO 2 every month.`,
      top3.length ? `Your top ${top3.length} actions are: ${actionsText}` : '',
      `Visit your dashboard to apply these changes and track your progress.`,
    ].filter(Boolean).join(' ')

    const utt = new SpeechSynthesisUtterance(script)
    utt.rate = 0.92
    utt.pitch = 1.0
    utt.lang = 'en-IN'
    // Prefer an Indian English voice if available
    const voices = window.speechSynthesis.getVoices()
    const indian = voices.find(v => v.lang.includes('IN') || v.name.includes('India'))
    if (indian) utt.voice = indian
    utt.onstart = () => setSpeaking(true)
    utt.onend = () => setSpeaking(false)
    utt.onerror = () => setSpeaking(false)
    window.speechSynthesis.speak(utt)
  }

  const stop = () => { window.speechSynthesis?.cancel(); setSpeaking(false) }

  if (!window.speechSynthesis) return null

  return (
    <button
      className={`btn-ghost gap-2 ${speaking ? 'ring-2 ring-eco-500 bg-eco-50 dark:bg-eco-400/15' : ''}`}
      onClick={speaking ? stop : speak}
      aria-label={speaking ? 'Stop voice readout' : 'Read out my savings'}
    >
      {speaking ? '🔇 Stop' : '🔊 Read aloud'}
    </button>
  )
}
