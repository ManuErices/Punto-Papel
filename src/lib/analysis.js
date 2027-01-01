// Cálculos de las pantallas de análisis. Son funciones puras: reciben las
// ventas, compras o movimientos ya cargados y devuelven datos para dibujar.
import { saleLines, marginPct, change } from './reportStats'
import { fmt, plural } from './format'
import { normalize } from './text'
import { LOW_MARGIN } from './pricing'

const DAY = 86400000
export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const dayDiff  = (a, b) => Math.round((midnight(b) - midnight(a)) / DAY) // round: por el cambio de hora
const dateOf   = (x) => x.createdAt?.toDate?.() || null
const short    = (d) => d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' })
const hourName = (h) => `${String(h).padStart(2, '0')}:00`

// ── Agrupar en el tiempo ─────────────────────────────────────────────────────
// Horas si es un solo día, días hasta mes y medio, luego semanas y meses
function buckets(from, to) {
  const days = dayDiff(from, to) + 1
  const unit = days <= 1 ? 'hour' : days <= 45 ? 'day' : days <= 184 ? 'week' : 'month'
  const index = (start) => (d) => ({
    hour:  () => d.getHours(),
    day:   () => dayDiff(start, d),
    week:  () => Math.floor(dayDiff(start, d) / 7),
    month: () => (d.getFullYear() - start.getFullYear()) * 12 + d.getMonth() - start.getMonth(),
  })[unit]()
  const count = unit === 'hour' ? 24 : index(from)(to) + 1
  const name = (i) => {
    if (unit === 'hour') return { label: hourName(i), title: hourName(i) }
    if (unit === 'month') {
      const d = new Date(from.getFullYear(), from.getMonth() + i, 1)
      return { label: d.toLocaleDateString('es-CL', { month: 'short' }), title: d.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }) }
    }
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i * (unit === 'week' ? 7 : 1))
    if (unit === 'day') return { label: short(d), title: d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }) }
    const end = new Date(Math.min(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6), to))
    return { label: short(d), title: `${short(d)} al ${short(end)}` }
  }
  return { unit, count, index, name }
}

export const UNIT_NAMES = { hour: 'por hora', day: 'por día', week: 'por semana', month: 'por mes' }

// Ventas del período y del anterior, alineadas: el primer día con el primero.
// Devuelve { unit, points: [{ label, title, now, prev }] }
export function timeline({ sales, prev, from, to, prevFrom }, now = new Date()) {
  const b = buckets(from, to)
  const blank = () => ({ revenue: 0, profit: 0, count: 0 })
  const fill = (list, start) => {
    const out = Array.from({ length: b.count }, blank)
    const index = b.index(start)
    for (const s of list) {
      const d = dateOf(s)
      const cell = d && out[index(d)]
      if (!cell) continue
      cell.revenue += s.total || 0
      cell.count   += 1
      for (const l of saleLines(s)) cell.profit += l.profit
    }
    return out
  }
  const cur = fill(sales, from), before = fill(prev, prevFrom)
  const reached = now > to ? b.count - 1 : b.index(from)(now)
  let points = cur.map((c, i) => ({ ...b.name(i), now: i <= reached ? c : null, prev: before[i] }))
  if (b.unit === 'hour') {
    // Solo el horario en que se vendió algo, con 9 a 19 como mínimo
    const used = points.map((p, i) => (p.now?.count || p.prev.count ? i : -1)).filter((i) => i >= 0)
    points = points.slice(Math.min(9, ...used), Math.max(19, ...used) + 1)
  }
  return { unit: b.unit, points }
}

// Ingresos y egresos de caja en el tiempo
export function cashTimeline(entries, from, to) {
  const b = buckets(from, to)
  const out = Array.from({ length: b.count }, (_, i) => ({ ...b.name(i), values: [0, 0] }))
  for (const e of entries) {
    const d = dateOf(e)
    const cell = d && out[b.index(from)(d)]
    if (cell) cell.values[e.type === 'in' ? 0 : 1] += e.amount
  }
  return { unit: b.unit, points: out }
}

// ── Productos ────────────────────────────────────────────────────────────────
// Clase A: los que juntos hacen el 80% de la venta. B: hasta el 95%. C: el resto
export function productRows(now, before) {
  const rows = [...now.byProduct].map(([name, d]) => ({
    name, ...d,
    margin: d.noCost >= d.revenue ? null : marginPct(d.profit, d.revenue),
    share:  now.revenue > 0 ? (d.revenue / now.revenue) * 100 : 0,
    prev:   before.byProduct.get(name)?.revenue || 0,
  })).sort((a, b) => b.revenue - a.revenue)
  let run = 0
  for (const r of rows) {
    r.abc = run < 80 ? 'A' : run < 95 ? 'B' : 'C'
    run += r.share
    r.delta = change(r.revenue, r.prev)
  }
  return rows
}

// Productos que se llevan juntos más de lo que sería casualidad
export function pairs(sales, min = 3) {
  const single = new Map(), both = new Map()
  for (const s of sales) {
    const names = [...new Set((s.items || []).map((i) => i.name).filter(Boolean))].sort().slice(0, 15)
    names.forEach((a, i) => {
      single.set(a, (single.get(a) || 0) + 1)
      names.slice(i + 1).forEach((b) => {
        const key = JSON.stringify([a, b])
        both.set(key, (both.get(key) || 0) + 1)
      })
    })
  }
  return [...both].flatMap(([key, count]) => {
    const [a, b] = JSON.parse(key)
    const lift = (count * sales.length) / (single.get(a) * single.get(b))
    if (count < min || lift < 1.2) return []
    // Se cuenta desde el menos vendido: ahí la relación es más clara
    const [from, to] = single.get(a) <= single.get(b) ? [a, b] : [b, a]
    return [{ key, from, to, count, pct: Math.round((count / single.get(from)) * 100) }]
  }).sort((x, y) => y.count - x.count || y.pct - x.pct)
}

// ── Días y horas ─────────────────────────────────────────────────────────────
// Venta promedio por día de la semana y hora. Se divide por cuántos lunes,
// martes, etc. hubo en el período, para que no gane el día que más se repite
export function weekPattern(sales, from, to, now = new Date()) {
  const end   = to > now ? now : to
  const times = Array(7).fill(0)
  for (let i = 0, n = dayDiff(from, end); i <= n; i++) {
    times[(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i).getDay() + 6) % 7]++
  }
  const sum = Array.from({ length: 7 }, () => Array(24).fill(0))
  const hours = new Map()
  for (const s of sales) {
    const d = dateOf(s)
    if (!d) continue
    sum[(d.getDay() + 6) % 7][d.getHours()] += s.total || 0
    const h = hours.get(d.getHours()) || { count: 0, revenue: 0 }
    hours.set(d.getHours(), { count: h.count + 1, revenue: h.revenue + (s.total || 0) })
  }
  const used  = [...hours.keys()]
  const first = Math.min(9, ...used), last = Math.max(19, ...used)
  const avg   = sum.map((row, w) => row.map((v) => (times[w] ? v / times[w] : 0)))
  return {
    hours: Array.from({ length: last - first + 1 }, (_, i) => hourName(first + i)),
    grid:  avg.map((row) => row.slice(first, last + 1)),
    days:  avg.map((row, w) => ({ key: w, label: WEEKDAYS[w], value: row.reduce((a, v) => a + v, 0), times: times[w] })),
    byHour: [...hours].map(([h, v]) => ({ key: h, label: hourName(h), ...v })).sort((a, b) => a.key - b.key),
  }
}

// ── Resultado ────────────────────────────────────────────────────────────────
// La mercadería no se resta: su costo ya se descontó en cada venta. Los retiros
// del dueño tampoco son un gasto del negocio
const NOT_EXPENSE = ['Mercadería', 'Retiro del dueño']

export function expensesOf(entries) {
  const byCategory = {}, excluded = {}
  for (const e of entries) {
    if (e.type !== 'out' || e.saleId || !(e.amount > 0)) continue
    const key  = e.category || 'Sin categoría'
    const into = NOT_EXPENSE.includes(key) ? excluded : byCategory
    into[key] = (into[key] || 0) + e.amount
  }
  const list = (o) => Object.entries(o).map(([key, value]) => ({ key, label: key, value })).sort((a, b) => b.value - a.value)
  return { list: list(byCategory), excluded: list(excluded), total: Object.values(byCategory).reduce((a, v) => a + v, 0) }
}

// ── Inventario ───────────────────────────────────────────────────────────────
export function stockValue(products) {
  const real = products.filter((p) => p.unit !== 'servicio' && p.stock > 0)
  const byCategory = new Map()
  let cost = 0, retail = 0, noCost = 0
  for (const p of real) {
    const value = p.stock * (p.cost || 0)
    cost   += value
    retail += p.stock * (p.price || 0)
    if (!p.cost) noCost++
    const key = p.category || 'Otros'
    byCategory.set(key, (byCategory.get(key) || 0) + value)
  }
  return {
    cost, retail, noCost, items: real.length,
    byCategory: [...byCategory].map(([key, value]) => ({ key, label: key, value })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value),
  }
}

// ── Lo más importante, en palabras ───────────────────────────────────────────
// Solo se afirma algo cuando hay ventas suficientes para que no sea casualidad
export function insights({ now, before, rows, pattern, multiDay }) {
  const out = []
  const add = (tone, text, tab) => out.push({ tone, text, tab })
  const ticket = (s) => (s.count ? s.revenue / s.count : 0)
  const pct = (n) => `${Math.abs(n).toFixed(0)}%`

  if (now.count < 10) return out
  if (before.count >= 10) {
    const rev = change(now.revenue, before.revenue)
    const cnt = change(now.count, before.count)
    const tkt = change(ticket(now), ticket(before))
    if (Math.abs(rev) < 3) add('flat', 'Vendiste prácticamente lo mismo que en el período anterior.')
    else {
      const up = rev > 0
      const why = Math.abs(cnt) >= Math.abs(tkt)
        ? `Se explica sobre todo por ${up ? 'más' : 'menos'} ventas (${plural(now.count, 'venta')} contra ${before.count}).`
        : `Se explica sobre todo porque cada cliente gastó ${up ? 'más' : 'menos'} (${fmt(ticket(now))} contra ${fmt(ticket(before))}).`
      add(up ? 'good' : 'bad', `Vendiste ${pct(rev)} ${up ? 'más' : 'menos'} que en el período anterior. ${why}`)
    }
    const cats = [...new Set([...now.byCategory.keys(), ...before.byCategory.keys()])]
      .map((c) => ({ c, diff: (now.byCategory.get(c)?.revenue || 0) - (before.byCategory.get(c)?.revenue || 0) }))
      .sort((a, b) => b.diff - a.diff)
    const min = before.revenue * 0.03
    const best = cats[0], worst = cats[cats.length - 1]
    if (best?.diff > min)   add('good', `La categoría que más creció es ${best.c}: ${fmt(best.diff)} más.`, 'productos')
    if (worst?.diff < -min) add('bad', `La que más bajó es ${worst.c}: ${fmt(-worst.diff)} menos.`, 'productos')
  }
  const a = rows.filter((r) => r.abc === 'A')
  if (rows.length >= 10) add('flat', `${plural(a.length, 'producto hace', 'productos hacen')} el 80% de tu venta, de ${rows.length} vendidos. Son los que no pueden faltar.`, 'productos')
  const thin = a.filter((r) => r.margin !== null && r.margin < LOW_MARGIN)
  if (thin.length > 0) add('bad', `${thin[0].name} vende mucho pero deja solo ${thin[0].margin}% de ganancia${thin.length > 1 ? `, y hay ${thin.length - 1} más así` : ''}. Revisa su precio.`, 'productos')
  if (multiDay && pattern) {
    const day = [...pattern.days].filter((d) => d.times >= 2).sort((x, y) => y.value - x.value)[0]
    if (day?.value > 0) add('flat', `Tu mejor día es el ${day.label.toLowerCase()}, con ${fmt(day.value)} en promedio.`, 'horarios')
  }
  return out
}

// ── Compras ──────────────────────────────────────────────────────────────────
const counts = (p) => p.status !== 'cancelado'

// Comprado en cada uno de los últimos `months` meses, terminando en el actual
export function purchasesByMonth(purchases, months = 12, now = new Date()) {
  const first = new Date(now.getFullYear(), now.getMonth() - months + 1, 1)
  const out = Array.from({ length: months }, (_, i) => {
    const d = new Date(first.getFullYear(), first.getMonth() + i, 1)
    return { label: d.toLocaleDateString('es-CL', { month: 'short' }), title: d.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }), values: [0] }
  })
  for (const p of purchases) {
    const d = dateOf(p)
    const cell = d && counts(p) && out[(d.getFullYear() - first.getFullYear()) * 12 + d.getMonth() - first.getMonth()]
    if (cell) cell.values[0] += p.total || 0
  }
  return out
}

export const lastYearOf = (purchases, now = new Date()) => {
  const from = new Date(now.getFullYear(), now.getMonth() - 11, 1)
  return purchases.filter((p) => dateOf(p) >= from)
}

export function purchasesBySupplier(purchases) {
  const map = new Map()
  for (const p of purchases) {
    if (!counts(p)) continue
    const key = normalize(p.supplier || 'Otro') // "Comcr" y "comcr" son el mismo
    const cur = map.get(key) || { key, label: p.supplier || 'Otro', value: 0 }
    map.set(key, { ...cur, value: cur.value + (p.total || 0) })
  }
  return [...map.values()].filter((s) => s.value > 0).sort((a, b) => b.value - a.value)
}

// Qué se le compra a un proveedor y cómo cambió el costo por unidad entre las
// dos últimas compras. `history` viene de la más nueva a la más antigua
export function supplierProducts(history) {
  const map = new Map()
  for (const p of history) {
    if (!counts(p) || p.status === 'credito') continue
    const seen = new Set()
    for (const i of p.items || []) {
      const key  = i.productId || i.name
      const pack = i.packSize > 0 ? i.packSize : 1
      const cost = (Number(i.unitCost) || 0) / pack
      if (!key) continue
      const cur = map.get(key) || { key, name: i.name, units: 0, total: 0, times: 0, cost: null, prevCost: null, last: dateOf(p) }
      cur.units += (Number(i.qty) || 0) * pack
      cur.total += i.subtotal || 0
      if (!seen.has(key)) {
        cur.times++
        if (cost > 0 && cur.cost === null) cur.cost = cost
        else if (cost > 0 && cur.prevCost === null) cur.prevCost = cost
        seen.add(key)
      }
      map.set(key, cur)
    }
  }
  return [...map.values()].map((r) => ({ ...r, delta: r.cost && r.prevCost ? change(r.cost, r.prevCost) : null }))
    .sort((a, b) => b.total - a.total)
}
