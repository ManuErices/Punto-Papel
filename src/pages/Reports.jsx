import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { getSalesByRange } from '../firebase/sales'
import { getProducts } from '../firebase/products'
import { getPurchases } from '../firebase/purchases'
import { Card, Badge, Button, Notice, Spinner } from '../components/ui'
import DateRangePicker, { useDateRange } from '../components/DateRangePicker'
import { fmt, plural } from '../lib/format'
import { paymentLabel, salePayments } from '../lib/payments'
import { summarize, saleLines, previousRange, change, marginPct } from '../lib/reportStats'
import { marginVariant } from '../lib/pricing'
import { suggestReorder, countSold } from '../lib/reorder'
import { downloadCSV } from '../lib/csv'

const pad   = (n) => String(n).padStart(2, '0')
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

function Metric({ label, value, delta, hint, gradient }) {
  return (
    <div className="rounded-2xl p-4" style={{ background: gradient }}>
      <p className="text-[10px] uppercase tracking-widest text-white/50 mb-2">{label}</p>
      <p className="text-[20px] font-semibold text-white tracking-tight tabular-nums">{value}</p>
      <p className="text-[11px] text-white/60 mt-1">
        {delta === null || delta === undefined ? hint : (
          <><span className={delta >= 0 ? 'text-emerald-300' : 'text-red-300'}>{delta >= 0 ? '↑' : '↓'} {Math.abs(delta).toFixed(0)}%</span> vs. período anterior</>
        )}
      </p>
    </div>
  )
}

function Section({ title, subtitle, empty, children }) {
  return (
    <Card>
      <h3 className="text-[13px] font-medium text-gray-900 dark:text-white/80">{title}</h3>
      {subtitle && <p className="text-[11px] text-gray-400 dark:text-white/30">{subtitle}</p>}
      <div className="mt-4">
        {empty ? <p className="text-xs text-gray-400 dark:text-white/25 text-center py-6">{empty}</p> : children}
      </div>
    </Card>
  )
}

function Bar({ label, pct, value }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] text-gray-500 dark:text-white/45 w-24 shrink-0 truncate" title={label}>{label}</span>
      <div className="flex-1 h-[6px] bg-black/[0.06] dark:bg-white/[0.08] rounded-full overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'linear-gradient(90deg,#6366f1,#8b5cf6)' }} />
      </div>
      <span className="text-[11px] text-gray-400 dark:text-white/30 w-20 text-right tabular-nums shrink-0">{value}</span>
    </div>
  )
}

function Row({ title, detail, value, valueDetail }) {
  return (
    <div className="flex items-center justify-between gap-2 py-2 border-b border-black/[0.04] dark:border-white/[0.04] last:border-none">
      <div className="min-w-0">
        <p className="text-[12px] text-gray-800 dark:text-white/75 truncate" title={title}>{title}</p>
        <p className="text-[10px] text-gray-400 dark:text-white/30">{detail}</p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-[12px] font-medium text-gray-900 dark:text-white tabular-nums">{value}</p>
        <div className="text-[10px] text-gray-400 dark:text-white/30">{valueDetail}</div>
      </div>
    </div>
  )
}

export default function Reports() {
  const navigate              = useNavigate()
  const dateRange             = useDateRange('7d')
  const [data, setData]       = useState(null) // { sales, prev, from, to }
  const [stock, setStock]     = useState(null) // { products, purchases }
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(false)
  const [topBy, setTopBy]     = useState('revenue')
  const request = useRef(0)

  const load = async () => {
    const id = ++request.current // si se cambia de período rápido, vale el último
    setLoading(true); setError(false)
    try {
      const { from, to } = dateRange.getRange()
      const before = previousRange(dateRange.preset, from, to)
      const [sales, prev] = await Promise.all([getSalesByRange(from, to), getSalesByRange(before.from, before.to)])
      if (id === request.current) setData({ sales, prev, from, to })
    } catch (err) {
      console.error(err)
      if (id === request.current) setError(true)
    } finally {
      if (id === request.current) setLoading(false)
    }
  }

  useEffect(() => {
    Promise.all([getProducts(), getPurchases()])
      .then(([products, purchases]) => setStock({ products, purchases })).catch(console.error)
  }, [])
  useEffect(() => { if (dateRange.preset !== 'custom') load() }, [dateRange.preset])

  const header = (
    <div className="flex items-start justify-between flex-wrap gap-3">
      <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">Reportes</h1>
      <div className="flex items-center gap-2 flex-wrap">
        <DateRangePicker preset={dateRange.preset} setPreset={dateRange.setPreset}
          customFrom={dateRange.customFrom} setCustomFrom={dateRange.setCustomFrom}
          customTo={dateRange.customTo} setCustomTo={dateRange.setCustomTo} onApply={load} />
        <Button onClick={() => handleExport()} variant="secondary" disabled={loading || !data?.sales.length}>↓ Exportar a Excel</Button>
      </div>
    </div>
  )

  const handleExport = () => {
    const rows = [['Fecha', 'Hora', 'Comprobante', 'Producto', 'Categoría', 'Cantidad', 'Precio unitario', 'Total cobrado', 'Costo', 'Ganancia sin IVA', 'Forma de pago']]
    for (const s of [...data.sales].reverse()) {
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
    downloadCSV(`ventas_${isoDay(data.from)}_${isoDay(data.to)}.csv`, rows)
  }

  if (error) return <div className="flex flex-col gap-4">{header}<Notice variant="error">No se pudieron cargar las ventas. Revisa la conexión y vuelve a elegir el período.</Notice></div>
  if (loading || !data) return <div className="flex flex-col gap-4">{header}<Spinner className="h-40" /></div>

  const { sales, from, to } = data
  const now    = summarize(sales)
  const before = summarize(data.prev)
  const ticket = (s) => (s.count ? Math.round(s.revenue / s.count) : 0)

  const byDay  = new Map()
  const byHour = new Map()
  for (const s of sales) {
    const d = s.createdAt?.toDate?.()
    if (!d) continue
    // Se agrupa por fecha completa: ordenar "dd-mm" como texto ponía 01-12 antes que 29-11
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    byDay.set(day, (byDay.get(day) || 0) + s.total)
    byHour.set(d.getHours(), (byHour.get(d.getHours()) || 0) + 1)
  }
  const days    = [...byDay].sort((a, b) => a[0] - b[0])
  const hours   = [...byHour].sort((a, b) => a[0] - b[0])
  const maxDay  = Math.max(...days.map((d) => d[1]), 1)
  const maxHour = Math.max(...hours.map((h) => h[1]), 1)
  const cats    = [...now.byCategory].sort((a, b) => b[1].revenue - a[1].revenue)
  const top     = [...now.byProduct].sort((a, b) => b[1][topBy] - a[1][topBy]).slice(0, 10)

  const sold       = countSold(sales)
  const noMovement = (stock?.products || []).filter((p) => p.unit !== 'servicio' && !sold[p.id] && p.stock > 0)
    .sort((a, b) => b.stock * (b.cost || 0) - a.stock * (a.cost || 0))
  const periodDays = Math.max(1, Math.round((to - from) / 86400000))
  const reorder    = stock ? suggestReorder({ ...stock, sold, days: periodDays }) : []
  const noCostPct  = now.revenue > 0 ? Math.round((now.revenueNoCost / now.revenue) * 100) : 0

  return (
    <div className="flex flex-col gap-4">
      {header}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Metric label="Ingresos totales" value={fmt(now.revenue)} delta={change(now.revenue, before.revenue)} hint="con IVA" gradient="linear-gradient(135deg,#1e1b4b,#312e81)" />
        <Metric label="Ganancia sin IVA" value={fmt(now.profit)} hint={now.margin === null ? '—' : `margen ${now.margin}%`} gradient="linear-gradient(135deg,#064e3b,#065f46)" />
        <Metric label="Transacciones" value={now.count} delta={change(now.count, before.count)} hint={plural(days.length, 'día con ventas', 'días con ventas')} gradient="linear-gradient(135deg,#4c1d95,#5b21b6)" />
        <Metric label="Ticket promedio" value={fmt(ticket(now))} delta={change(ticket(now), ticket(before))} hint="por venta" gradient="linear-gradient(135deg,#1c1917,#292524)" />
      </div>

      {noCostPct > 0 && (
        <Notice>
          El {noCostPct}% de lo vendido no tiene costo registrado (fotocopias o productos sin costo), y se cuenta completo como ganancia. La ganancia real es menor.
        </Notice>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title="Ventas por día" empty={days.length === 0 && 'Sin ventas en este período'}>
          <div className="flex items-end gap-1.5 h-32">
            {days.map(([key, val]) => (
              <div key={key} className="flex flex-col items-center gap-1 flex-1 min-w-0">
                <div className="w-full rounded-t-md" title={fmt(val)}
                  style={{ height: `${Math.max(4, Math.round((val / maxDay) * 112))}px`, background: 'linear-gradient(180deg,#8b5cf6,#6366f1)' }} />
                <span className="text-[9px] text-gray-400 dark:text-white/25">
                  {new Date(key).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Por categoría" empty={cats.length === 0 && 'Sin ventas en este período'}>
          <div className="flex flex-col gap-2.5">
            {cats.map(([cat, v]) => <Bar key={cat} label={cat} pct={Math.round((v.revenue / cats[0][1].revenue) * 100) || 0} value={fmt(v.revenue)} />)}
          </div>
        </Section>

        <Section title="Productos más importantes" empty={top.length === 0 && 'Sin ventas en este período'}>
          <div className="flex gap-3 text-[11px] font-medium mb-1">
            {[['revenue', 'Por venta'], ['profit', 'Por ganancia'], ['qty', 'Por unidades']].map(([key, label]) => (
              <button key={key} onClick={() => setTopBy(key)} aria-pressed={topBy === key}
                className={topBy === key ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-400 dark:text-white/30'}>{label}</button>
            ))}
          </div>
          {top.map(([name, d]) => {
            const m = marginPct(d.profit, d.revenue)
            return <Row key={name} title={name} detail={`${plural(d.qty, 'unidad', 'unidades')} · ganancia ${fmt(d.profit)}`}
              value={fmt(d.revenue)} valueDetail={m !== null && <Badge variant={marginVariant(m)}>{m}%</Badge>} />
          })}
        </Section>

        <Section title="Reposición sugerida" subtitle="Según lo vendido en este período; descuenta lo que ya viene en camino"
          empty={!stock ? 'Cargando...'
            : periodDays < 7 ? 'Elige un período de 7 días o más para calcularla'
            : reorder.length === 0 && 'Nada por reponer'}>
          {reorder.slice(0, 8).map((r) => (
            <Row key={r.product.id} title={r.product.name}
              detail={`Quedan ${r.product.stock}${r.daysLeft !== null ? ` · alcanza ${plural(r.daysLeft, 'día')}` : ''}`}
              value={`pedir ${r.units}`} valueDetail={r.supplier} />
          ))}
          <button onClick={() => navigate('/compras?sugerido=1')} className="mt-3 text-[12px] font-medium text-indigo-500 dark:text-indigo-400">
            Crear pedido sugerido{reorder.length > 8 ? ` (${reorder.length} productos)` : ''} →
          </button>
        </Section>

        <Section title="Método de pago" empty={now.byPayment.size === 0 && 'Sin ventas en este período'}>
          {[...now.byPayment].sort((a, b) => b[1].revenue - a[1].revenue).map(([method, v]) => (
            <Row key={method} title={paymentLabel(method)} detail={`${Math.round((v.revenue / now.revenue) * 100) || 0}% de las ventas`} value={fmt(v.revenue)} />
          ))}
        </Section>

        <Section title="Horas de más venta" empty={hours.length === 0 && 'Sin ventas en este período'}>
          <div className="flex flex-col gap-2">
            {hours.map(([hour, count]) => <Bar key={hour} label={`${pad(hour)}:00`} pct={Math.round((count / maxHour) * 100)} value={plural(count, 'venta')} />)}
          </div>
        </Section>

        <Section title="Sin movimiento" subtitle="Con stock y sin ventas en este período, desde la mayor plata detenida"
          empty={!stock ? 'Cargando...' : noMovement.length === 0 && 'Todos los productos tuvieron ventas'}>
          {noMovement.slice(0, 10).map((p) => (
            <Row key={p.id} title={p.name} detail={p.category || 'Sin categoría'} value={p.cost ? fmt(p.cost * p.stock) : '—'} valueDetail={`${p.stock} en stock`} />
          ))}
          {noMovement.length > 10 && <p className="text-[11px] text-gray-400 dark:text-white/30 mt-2">y {noMovement.length - 10} más</p>}
        </Section>
      </div>
    </div>
  )
}
