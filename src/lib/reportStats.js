import { salePayments } from './payments'

const IVA = 1.19

// Líneas de una venta con lo que realmente se cobró por cada una (repartiendo
// el descuento general) y su ganancia. Precio y costo llevan IVA, así que la
// ganancia se muestra sin él: el IVA no es plata del negocio.
export function saleLines(sale) {
  const items  = sale.items || []
  const gross  = items.reduce((a, i) => a + (i.subtotal || 0), 0)
  const factor = gross > 0 ? (sale.total || 0) / gross : 1
  return items.map((i) => {
    const revenue = (i.subtotal || 0) * factor
    const cost    = (Number(i.costAtSale) || 0) * (i.qty || 0)
    return { item: i, revenue, cost, profit: (revenue - cost) / IVA, noCost: cost === 0 && revenue > 0 }
  })
}

export function summarize(sales) {
  const sum = {
    revenue: 0, profit: 0, cost: 0, units: 0, revenueNoCost: 0, count: sales.length,
    byProduct: new Map(), byCategory: new Map(), byPayment: new Map(),
  }
  const add = (map, key, data) => {
    const cur = map.get(key) || { revenue: 0, profit: 0, qty: 0, noCost: 0 }
    map.set(key, {
      revenue: cur.revenue + data.revenue, profit: cur.profit + (data.profit || 0), qty: cur.qty + (data.qty || 0),
      noCost: cur.noCost + (data.noCost || 0), category: cur.category || data.category, productId: cur.productId || data.productId,
    })
  }
  for (const sale of sales) {
    sum.revenue += sale.total || 0
    for (const l of saleLines(sale)) {
      const category = l.item.category || 'Otros'
      const data = {
        revenue: l.revenue, profit: l.profit, qty: l.item.qty, category,
        noCost: l.noCost ? l.revenue : 0, productId: l.item.isService ? null : l.item.productId,
      }
      sum.profit += l.profit
      sum.cost   += l.cost
      sum.units  += l.item.qty || 0
      if (l.noCost) sum.revenueNoCost += l.revenue
      add(sum.byProduct, l.item.name, data)
      add(sum.byCategory, category, data)
    }
    for (const p of salePayments(sale)) add(sum.byPayment, p.method, { revenue: p.amount })
  }
  sum.margin = marginPct(sum.profit, sum.revenue)
  return sum
}

// % de lo vendido (sin IVA) que queda como ganancia
export const marginPct = (profit, revenue) =>
  revenue > 0 ? Math.round((profit / (revenue / IVA)) * 100) : null

export const change = (now, before) => (before > 0 ? ((now - before) / before) * 100 : null)

// Período anterior comparable. "Este mes" se compara con los mismos días del
// mes pasado, "Este año" con los mismos días del año pasado y "Mes pasado" con
// el mes completo anterior a ese; el resto, con la misma
// cantidad de días hacia atrás. Si termina hoy, se compara hasta esta misma hora.
export function previousRange(preset, from, to, now = new Date()) {
  const end  = to > now ? now : to
  const prev = { from: new Date(from), to: new Date(end) }
  if (preset === 'month') {
    prev.from.setMonth(prev.from.getMonth() - 1)
    const lastDay = new Date(from.getFullYear(), from.getMonth(), 0).getDate()
    prev.to.setDate(Math.min(end.getDate(), lastDay))
    prev.to.setMonth(from.getMonth() - 1)
    return prev
  }
  if (preset === 'lastMonth') {
    prev.from = new Date(from.getFullYear(), from.getMonth() - 1, 1)
    prev.to   = new Date(from.getTime() - 1)
    return prev
  }
  if (preset === 'year') {
    prev.from.setFullYear(prev.from.getFullYear() - 1)
    prev.to.setFullYear(prev.to.getFullYear() - 1)
    return prev
  }
  const days = Math.round((new Date(to).setHours(0, 0, 0, 0) - new Date(from).setHours(0, 0, 0, 0)) / 86400000) + 1
  prev.from.setDate(prev.from.getDate() - days)
  prev.to.setDate(prev.to.getDate() - days)
  return prev
}
