// Costo y precio van ambos CON IVA en toda la app.
export const DEFAULT_TARGET_MARGIN = 40 // % sobre el precio de venta
export const LOW_MARGIN = 20

export const marginOf = (price, cost) =>
  price > 0 && cost > 0 ? Math.round(((price - cost) / price) * 100) : null

export const marginVariant = (margin) => (margin < 0 ? 'danger' : margin < LOW_MARGIN ? 'low' : 'ok')

// Precio para ganar ese margen, redondeado hacia arriba a $10 (o $50 desde $1.000)
export function suggestPrice(cost, marginPct = DEFAULT_TARGET_MARGIN) {
  if (!(cost > 0) || !(marginPct >= 0) || marginPct >= 100) return 0
  const raw  = cost / (1 - marginPct / 100)
  const step = raw >= 1000 ? 50 : 10
  return Math.ceil(Math.round(raw * 100) / 100 / step) * step
}
