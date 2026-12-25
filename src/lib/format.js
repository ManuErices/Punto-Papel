const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 })

export const fmt = (n) => clp.format(Number(n) || 0)

export const fmtTime = (ts) =>
  ts?.toDate?.().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) || ''

export const fmtDate = (ts) => ts?.toDate?.().toLocaleDateString('es-CL') || '—'

export const plural = (n, uno, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`
