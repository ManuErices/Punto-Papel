import { isOpenPurchase, pendingQty } from './purchaseStatus'

const COVER_DAYS = 30 // se pide para cubrir un mes de ventas
const ALERT_DAYS = 14 // y se avisa cuando el stock alcanza para menos de dos semanas

// Qué conviene reponer, según el stock mínimo y lo que se vende.
// `sold` = { productId: unidades vendidas en los últimos `days` días }
export function suggestReorder({ products, sold, days, purchases = [] }) {
  // Unidades que ya vienen en camino, y a quién se le compró por última vez
  const incoming = new Map()
  const supplier = new Map()
  for (const p of purchases) { // vienen de la más nueva a la más antigua
    for (const i of p.items || []) {
      if (!i.productId) continue
      if (!supplier.has(i.productId) && p.status !== 'cancelado') supplier.set(i.productId, p.supplier)
      if (isOpenPurchase(p)) {
        incoming.set(i.productId, (incoming.get(i.productId) || 0) + pendingQty(i) * (i.packSize > 0 ? i.packSize : 1))
      }
    }
  }

  return products.flatMap((p) => {
    if (p.unit === 'servicio') return []
    const perDay    = (sold[p.id] || 0) / days
    const available = (p.stock || 0) + (incoming.get(p.id) || 0)
    const minStock  = p.minStock ?? 5
    const daysLeft  = perDay > 0 ? Math.floor(available / perDay) : null
    if (available > minStock && (daysLeft === null || daysLeft >= ALERT_DAYS)) return []

    const units = Math.max(Math.ceil(perDay * COVER_DAYS), minStock * 2, 1) - available
    if (units <= 0) return []
    return [{ product: p, units, daysLeft, soldPerWeek: perDay * 7, incoming: incoming.get(p.id) || 0, supplier: supplier.get(p.id) || null }]
  }).sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || b.soldPerWeek - a.soldPerWeek)
}

// Unidades vendidas por producto en una lista de ventas
export function countSold(sales) {
  const sold = {}
  for (const s of sales) {
    for (const i of s.items || []) {
      if (!i.isService && i.productId) sold[i.productId] = (sold[i.productId] || 0) + i.qty
    }
  }
  return sold
}
