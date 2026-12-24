// Lo que el POS guarda en este equipo: el carrito en curso y las ventas en
// espera (separados por usuario) y los más vendidos del día.
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* sin espacio: no es crítico */ }
}

const EMPTY = { cart: [], discount: 0, held: [] }

export const readPos  = (uid) => ({ ...EMPTY, ...read(`pp-pos-${uid}`, {}) })
export const writePos = (uid, data) => write(`pp-pos-${uid}`, data)

// Un carrito guardado puede tener precios o stock antiguos: se ponen al día, y
// se quitan los productos que ya no existen
export function refreshCart(cart, products) {
  const byId = new Map(products.map((p) => [p.id, p]))
  return cart.flatMap((item) => {
    if (item.isService) return [item]
    const p = byId.get(item.productId)
    if (!p) return []
    const price = p.price || 0
    return [{ ...item, name: p.name, price, stock: p.stock, minStock: p.minStock ?? 5,
      subtotal: item.qty * price * (1 - (item.discount || 0) / 100) }]
  })
}

// Unidades vendidas por producto en los últimos 30 días. Se calcula una vez al
// día porque obliga a leer todas las ventas del mes.
export async function getSalesCounts(loadSales) {
  const today  = new Date().toDateString()
  const cached = read('pp-top-products', null)
  if (cached?.day === today) return cached.counts
  const counts = {}
  for (const sale of await loadSales()) {
    for (const i of sale.items || []) {
      if (!i.isService && i.productId) counts[i.productId] = (counts[i.productId] || 0) + i.qty
    }
  }
  write('pp-top-products', { day: today, counts })
  return counts
}
