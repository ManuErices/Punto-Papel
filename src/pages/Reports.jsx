import { useState, useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getSalesByRange } from '../firebase/sales'
import { getProducts } from '../firebase/products'
import { getPurchases } from '../firebase/purchases'
import { Button, Notice, Spinner } from '../components/ui'
import { Page, Kpi, KpiGrid, Tabs } from '../components/ui/panels'
import DateRangePicker, { useDateRange, LONG_PRESETS } from '../components/DateRangePicker'
import { fmt, fmtNum } from '../lib/format'
import { paymentLabel, salePayments } from '../lib/payments'
import { summarize, saleLines, previousRange, change } from '../lib/reportStats'
import { timeline, productRows, weekPattern } from '../lib/analysis'
import { suggestReorder, countSold } from '../lib/reorder'
import { downloadCSV } from '../lib/csv'
import { Overview, Products, Hours, Inventory, Result } from './ReportTabs'

const TABS = [
  { key: 'resumen',    label: 'Resumen' },
  { key: 'productos',  label: 'Productos' },
  { key: 'horarios',   label: 'Días y horas' },
  { key: 'inventario', label: 'Inventario' },
  { key: 'resultado',  label: 'Cuánto queda' },
]

const pad    = (n) => String(n).padStart(2, '0')
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const nice   = (d) => d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })

function exportSales({ sales, from, to }) {
  const rows = [['Fecha', 'Hora', 'Comprobante', 'Producto', 'Categoría', 'Cantidad', 'Precio unitario', 'Total cobrado', 'Costo', 'Ganancia sin IVA', 'Forma de pago']]
  for (const s of [...sales].reverse()) {
    const d   = s.createdAt?.toDate?.()
    const pay = salePayments(s).map((p) => paymentLabel(p.method)).join(' + ')
    for (const l of saleLines(s)) {
      rows.push([
        d ? `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}` : '', d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '',
        String(s.receipt || s.id).slice(-6), l.item.name, l.item.category || 'Otros', l.item.qty, l.item.priceAtSale ?? l.item.price ?? '',
        Math.round(l.revenue), l.noCost ? '' : Math.round(l.cost), l.noCost ? '' : Math.round(l.profit), pay,
      ])
    }
  }
  downloadCSV(`ventas_${isoDay(from)}_${isoDay(to)}.csv`, rows)
}

// Todo lo que se calcula de las ventas, una sola vez por período
function analyze({ sales, prev, from, to, prevFrom }) {
  const now    = summarize(sales)
  const before = summarize(prev)
  return {
    sales, from, to, now, before,
    days:    Math.max(1, Math.round((to - from) / 86400000)),
    line:    timeline({ sales, prev, from, to, prevFrom }),
    rows:    productRows(now, before),
    pattern: weekPattern(sales, from, to),
  }
}

export default function Reports() {
  const [params, setParams]   = useSearchParams() // ?ver=pestaña&categoria=
  const dateRange             = useDateRange('30d')
  const [data, setData]       = useState(null) // { sales, prev, from, to, prevFrom }
  const [stock, setStock]     = useState(null) // { products, purchases }, o false si falló
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(false)
  const request = useRef(0)

  const load = async () => {
    const id = ++request.current // si se cambia de período rápido, vale el último
    setLoading(true); setError(false)
    try {
      const { from, to } = dateRange.getRange()
      const before = previousRange(dateRange.preset, from, to)
      const [sales, prev] = await Promise.all([getSalesByRange(from, to), getSalesByRange(before.from, before.to)])
      if (id === request.current) setData({ sales, prev, from, to, prevFrom: before.from })
    } catch (err) {
      console.error(err)
      if (id === request.current) setError(true)
    } finally {
      if (id === request.current) setLoading(false)
    }
  }

  useEffect(() => {
    Promise.all([getProducts(), getPurchases()])
      .then(([products, purchases]) => setStock({ products, purchases }))
      .catch((err) => { console.error(err); setStock(false) })
  }, [])
  useEffect(() => { if (dateRange.preset !== 'custom') load() }, [dateRange.preset])

  const base = useMemo(() => data && analyze(data), [data])
  const r = useMemo(() => {
    if (!base) return null
    const sold = countSold(base.sales)
    return {
      ...base,
      noMovement: (stock?.products || []).filter((p) => p.unit !== 'servicio' && !sold[p.id] && p.stock > 0),
      reorder:    stock ? suggestReorder({ ...stock, sold, days: base.days }) : [],
    }
  }, [base, stock])

  const tab      = TABS.some((t) => t.key === params.get('ver')) ? params.get('ver') : 'resumen'
  const category = params.get('categoria') || ''
  const goTo = (ver, categoria = '') =>
    setParams({ ...(ver !== 'resumen' && { ver }), ...(categoria && { categoria }) }, { replace: true })

  const ticket    = (s) => (s.count ? Math.round(s.revenue / s.count) : 0)
  const noCostPct = r?.now.revenue > 0 ? Math.round((r.now.revenueNoCost / r.now.revenue) * 100) : 0
  const spark     = (key) => r.line.points.map((p) => p.now && p.now[key])

  return (
    <Page title="Reportes" subtitle={r && !loading && !error ? `Del ${nice(r.from)} al ${nice(r.to)}` : 'Cómo va el negocio'}
      actions={<>
        <DateRangePicker presets={LONG_PRESETS} preset={dateRange.preset} setPreset={dateRange.setPreset}
          customFrom={dateRange.customFrom} setCustomFrom={dateRange.setCustomFrom}
          customTo={dateRange.customTo} setCustomTo={dateRange.setCustomTo} onApply={load} />
        <Button onClick={() => exportSales(data)} variant="secondary" disabled={loading || error || !data?.sales.length}>↓ Exportar a Excel</Button>
      </>}>
      {error ? <Notice variant="error">No se pudieron cargar las ventas. Revisa la conexión y vuelve a elegir el período.</Notice>
        : loading || !r ? <Spinner className="h-40" /> : (
          <>
            <KpiGrid>
              <Kpi icon="money" label="Ventas con IVA" value={fmt(r.now.revenue)} delta={change(r.now.revenue, r.before.revenue)} hint={`antes ${fmt(r.before.revenue)}`} spark={spark('revenue')} />
              <Kpi icon="profit" label="Ganancia sin IVA" value={fmt(r.now.profit)} delta={change(r.now.profit, r.before.profit)} hint={r.now.margin === null ? '' : `margen ${r.now.margin}%`} spark={spark('profit')} />
              <Kpi icon="receipt" label="Transacciones" value={r.now.count} delta={change(r.now.count, r.before.count)} hint={`antes ${r.before.count}`} spark={spark('count')} />
              <Kpi icon="ticket" label="Ticket promedio" value={fmt(ticket(r.now))} delta={change(ticket(r.now), ticket(r.before))}
hint={r.now.count ? `${fmtNum(r.sales.reduce((a, s) => a + (s.items?.length || 0), 0) / r.now.count)} productos por venta` : ''} />
            </KpiGrid>
            {noCostPct > 0 && (
              <Notice>
                El {noCostPct}% de lo vendido no tiene costo registrado (fotocopias o productos sin costo), y se cuenta completo como ganancia. La ganancia real es menor.
              </Notice>
            )}
            <Tabs options={TABS} value={tab} onChange={(k) => goTo(k)} />
            {tab === 'resumen'    && <Overview r={r} goTo={goTo} />}
            {tab === 'productos'  && <Products r={r} category={category} setCategory={(c) => goTo('productos', c)} />}
            {tab === 'horarios'   && <Hours r={r} />}
            {tab === 'inventario' && <Inventory r={r} stock={stock} />}
            {tab === 'resultado'  && <Result r={r} />}
          </>
        )}
    </Page>
  )
}
