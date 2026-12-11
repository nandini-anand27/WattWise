// Thin API client. Vite proxies /api and /uploads to the FastAPI backend.
async function req(path, options = {}) {
  const res = await fetch(path, options)
  let body = null
  try { body = await res.json() } catch { /* non-JSON error page */ }
  if (!res.ok) {
    const detail = body && body.detail
    if (detail && detail.message) throw new Error(detail.message)
    throw new Error(body?.message || `Request failed (${res.status})`)
  }
  return body
}

const json = (method, payload) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
})

export const api = {
  uploadBill: async (file, onProgressLabel) => {
    onProgressLabel && onProgressLabel('Uploading photo…')
    const form = new FormData()
    form.append('file', file, file.name)
    return req('/api/bills/upload', { method: 'POST', body: form })
  },
  saveBill: (payload) => req('/api/bills', json('POST', payload)),
  listBills: () => req('/api/bills'),
  analyzeBill: (id) => req(`/api/bills/${id}/analysis`),
  applyAction: (id, action, applied) =>
    req(`/api/bills/${id}/apply`, json('POST', { action, applied })),
  deleteBill: (id) => req(`/api/bills/${id}`, { method: 'DELETE' }),
  simulate: (payload) => req('/api/simulate', json('POST', payload)),
  getTariffs: () => req('/api/tariffs'),
  putTariffs: (payload) => req('/api/tariffs', json('PUT', payload)),
  getAppliances: () => req('/api/appliances'),
  saveAppliances: (payload) => req('/api/appliances', json('POST', payload)),
  sampleData: (clear = false) => req('/api/sample-data', json('POST', { clear })),
  insights: () => req('/api/insights'),
  // ── New feature APIs ──
  explainBill: (id) => req(`/api/bills/${id}/explain`, { method: 'POST' }),
  billScore: (id) => req(`/api/bills/${id}/score`),
  neighbours: (id) => req(`/api/bills/${id}/neighbours`),
  forecast: (id) => req(`/api/bills/${id}/forecast`),
  carbonOffset: (co2Kg) => req(`/api/carbon-offset?co2_kg=${co2Kg}`),
  leaderboard: (rooms) => req('/api/leaderboard', json('POST', rooms)),
}

export const fmt = {
  rs: (v) => (v == null ? '—' : `₹${Math.round(v).toLocaleString('en-IN')}`),
  rsExact: (v) => (v == null ? '—' : `₹${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`),
  kwh: (v) => (v == null ? '—' : `${Math.round(v)} kWh`),
  kg: (v) => (v == null ? '—' : `${Number(v).toFixed(1)} kg`),
}
