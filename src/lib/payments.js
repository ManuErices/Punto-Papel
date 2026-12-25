// Medios de pago, en un solo lugar para que POS, caja, reportes y comprobante
// muestren siempre lo mismo.
export const PAYMENT_METHODS = [
  { key: 'cash',     label: 'Efectivo',      hint: 'Calcula vuelto' },
  { key: 'debit',    label: 'Débito',        hint: 'Tarjeta débito' },
  { key: 'credit',   label: 'Crédito',       hint: 'Tarjeta crédito' },
  { key: 'transfer', label: 'Transferencia', hint: 'Pago digital' },
]

export const PAYMENT_LABELS = {
  ...Object.fromEntries(PAYMENT_METHODS.map((m) => [m.key, m.label])),
  mixed: 'Pago mixto',
}

export const paymentLabel = (key) => PAYMENT_LABELS[key] || key || 'Efectivo'

// Detalle de cómo se pagó una venta. Las ventas antiguas no traen `payments`:
// se pagaron completas con un solo medio.
export const salePayments = (sale) =>
  sale.payments?.length > 0
    ? sale.payments
    : [{ method: sale.paymentMethod || 'cash', amount: sale.total || 0 }]

// Medio de un movimiento de caja. Los manuales antiguos no lo guardaban y
// siempre se consideraron efectivo.
export const entryMethod = (entry) => entry.paymentMethod || 'cash'

export function balanceByMethod(entries) {
  const result = Object.fromEntries(PAYMENT_METHODS.map((m) => [m.key, 0]))
  for (const e of entries) {
    const key = entryMethod(e)
    result[key] = (result[key] || 0) + (e.type === 'in' ? e.amount : -e.amount)
  }
  return result
}

// Calcula cómo queda pagada una venta.
// - Un solo medio: `received` es el efectivo entregado (vacío = pago justo).
// - Mixto: `mixed` = { cash: '5000', debit: '3000' }. Si sobra, el vuelto sale
//   del efectivo; con tarjeta o transferencia no se puede cobrar de más.
export function resolvePayment({ method, total, received = '', mixed = {} }) {
  if (method !== 'mixed') {
    const given = method === 'cash' && received !== '' ? Number(received) : null
    return {
      payments:  [{ method, amount: total }],
      received:  given,
      change:    given === null ? 0 : Math.max(0, given - total),
      shortfall: given === null ? 0 : Math.max(0, total - given),
      excess:    0,
    }
  }
  const amounts   = PAYMENT_METHODS.map((m) => ({ method: m.key, amount: Math.max(0, Number(mixed[m.key]) || 0) }))
  const cash      = amounts.find((a) => a.method === 'cash').amount
  const paid      = amounts.reduce((a, p) => a + p.amount, 0)
  const over      = Math.max(0, paid - total)
  const change    = Math.min(over, cash)
  const payments  = amounts
    .map((a) => (a.method === 'cash' ? { ...a, amount: a.amount - change } : a))
    .filter((a) => a.amount > 0)
  return {
    payments:  payments.length > 0 ? payments : [{ method: 'cash', amount: 0 }],
    received:  cash > 0 ? cash : null,
    change,
    shortfall: Math.max(0, total - paid),
    excess:    over - change, // cobrado de más con tarjeta o transferencia
  }
}
