const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 })

export const fmt = (n) => clp.format(Number(n) || 0).replace('$-', '-$')

export const fmtTime = (ts) =>
  ts?.toDate?.().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) || ''

export const fmtDate = (ts) => ts?.toDate?.().toLocaleDateString('es-CL') || '—'

export const plural = (n, uno, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`

// Montos abreviados para ejes y espacios chicos: $950, $45 mil, $1,2 M
export function fmtShort(n) {
  const v = Number(n) || 0
  const sign = v < 0 ? '-' : ''
  const a = Math.abs(v)
  if (a >= 999500) return `${sign}$${(a / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 })} M`
  if (a >= 1000)   return `${sign}$${Math.round(a / 1000)} mil`
  return fmt(v)
}

export const fmtNum = (n) => (Number(n) || 0).toLocaleString('es-CL', { maximumFractionDigits: 1 })
