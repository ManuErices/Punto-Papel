// Pestañas de Reportes. Cada una recibe los datos ya calculados en Reports.jsx
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getCashflowByRange } from '../firebase/cashflow'
import { Badge, Button, Notice, Spinner, inputCls } from '../components/ui'
import { Panel, Kpi, KpiGrid, Delta, Segmented, Row, DataTable, LinkButton } from '../components/ui/panels'
import { TrendChart, BarList, ShareBar, Heatmap, ColumnChart } from '../components/charts'
import { fmt, fmtShort, fmtNum, plural } from '../lib/format'
import { paymentLabel, PAYMENT_METHODS } from '../lib/payments'
import { change } from '../lib/reportStats'
import { LOW_MARGIN } from '../lib/pricing'
import { matchesSearch } from '../lib/text'
import { downloadCSV } from '../lib/csv'
import { insights, pairs, expensesOf, stockValue, UNIT_NAMES } from '../lib/analysis'

const NO_SALES = 'Sin ventas en este período'
const count    = (n) => String(Math.round(n))

const MARGIN_HELP = 'Ganancia sobre la venta, ambas sin IVA'
function Margin({ value }) {
  if (value === null) return <span title="Sin costo registrado">—</span>
  return <Badge variant={value < 0 ? 'danger' : value < LOW_MARGIN ? 'low' : 'ok'}>{value}%</Badge>
}

const METRICS = [
  { key: 'revenue', label: 'Ventas',        format: fmt, axis: fmtShort },
  { key: 'profit',  label: 'Ganancia',      format: fmt, axis: fmtShort },
  { key: 'count',   label: 'Transacciones', format: count, axis: count },
]

const TONES = {
  good: { icon: '▲', cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
  bad:  { icon: '!', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' },
  flat: { icon: 'i', cls: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400' },
}

export function Overview({ r, goTo }) {
  const [metric, setMetric] = useState('revenue')
  const { now, before, line, rows, pattern } = r
  const m    = METRICS.find((x) => x.key === metric)
  const cats = [...now.byCategory].sort((a, b) => b[1].revenue - a[1].revenue)
  const tips = insights({ now, before, rows, pattern, multiDay: r.days >= 14 })

  return (
    <>
      <Panel title={`${m.label} ${UNIT_NAMES[line.unit]}`} subtitle="La línea gris es el período anterior equivalente"
        action={<Segmented label="Qué mostrar" options={METRICS} value={metric} onChange={setMetric} />}
        empty={now.count === 0 && before.count === 0 && NO_SALES}>
        <TrendChart label={`${m.label} ${UNIT_NAMES[line.unit]}`} names={['Este período', 'Período anterior']} format={m.format} formatAxis={m.axis}
          points={line.points.map((p) => ({ label: p.label, title: p.title, values: [p.now && p.now[metric], p.prev[metric]] }))} />
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Panel title="Lo más importante" className="lg:col-span-3" empty={tips.length === 0 && 'Faltan ventas para sacar conclusiones. Prueba con un período más largo.'}>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3.5">
            {tips.map((t) => (
              <li key={t.text} className="flex gap-3 items-start">
                <span aria-hidden="true" className={`w-6 h-6 rounded-lg shrink-0 flex items-center justify-center text-[11px] font-bold ${TONES[t.tone].cls}`}>{TONES[t.tone].icon}</span>
                <p className="text-[13px] leading-relaxed text-gray-700 dark:text-white/75">
                  {t.text}{t.tab && <> <LinkButton onClick={() => goTo(t.tab)}>Ver detalle</LinkButton></>}
                </p>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Ventas por categoría" subtitle="Toca una para ver sus productos" className="lg:col-span-2" empty={cats.length === 0 && NO_SALES}>
          <BarList format={fmt} onPick={(c) => goTo('productos', c.key)} items={cats.slice(0, 8).map(([key, v]) => ({
            key, label: key, value: v.revenue,
            detail: <>{Math.round((v.revenue / now.revenue) * 100) || 0}% del total <Delta value={change(v.revenue, before.byCategory.get(key)?.revenue || 0)} /></>,
          }))} />
          {cats.length > 8 && <LinkButton className="mt-3" onClick={() => goTo('productos')}>Ver las {cats.length} categorías</LinkButton>}
        </Panel>

        <Panel title="Cómo te pagan" empty={now.byPayment.size === 0 && NO_SALES}>
          <ShareBar format={fmt} items={PAYMENT_METHODS.map((p, i) => ({
            key: p.key, label: paymentLabel(p.key), value: now.byPayment.get(p.key)?.revenue || 0, color: `var(--chart-${i + 1})`,
          }))} />
        </Panel>
      </div>
    </>
  )
}

const ABC_HELP = { A: 'Hacen el 80% de tu venta', B: 'Aportan el 15% siguiente', C: 'El 5% final' }

export function Products({ r, category, setCategory }) {
  const [search, setSearch] = useState('')
  const [abc, setAbc]       = useState('')
  const { rows, now, sales } = r
  const categories = [...now.byCategory.keys()].sort((a, b) => a.localeCompare(b, 'es'))
  const shown  = rows.filter((p) => (!category || p.category === category) && (!abc || p.abc === abc) && matchesSearch(search, p.name))
  const total  = shown.reduce((a, p) => ({ revenue: a.revenue + p.revenue, profit: a.profit + p.profit, qty: a.qty + p.qty }), { revenue: 0, profit: 0, qty: 0 })
  const together = useMemo(() => pairs(sales), [sales])

  const handleExport = () => downloadCSV('productos_vendidos.csv', [
    ['Producto', 'Categoría', 'Clase', 'Unidades', 'Ventas', 'Ganancia sin IVA', 'Margen %', '% de la venta', 'Ventas período anterior'],
    ...shown.map((p) => [p.name, p.category, p.abc, p.qty, Math.round(p.revenue), Math.round(p.profit), p.margin ?? '', p.share.toFixed(1).replace('.', ','), Math.round(p.prev)]),
  ])

  return (
    <>
      <Panel flush title="Productos vendidos" subtitle="Toca un encabezado para ordenar"
        action={<Button variant="secondary" onClick={handleExport} disabled={shown.length === 0}>↓ Exportar</Button>}>
        <div className="flex flex-wrap items-center gap-2 px-4 md:px-5 pb-4">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar producto..." aria-label="Buscar producto" className={`${inputCls} w-full sm:w-64`} />
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Categoría" className={`${inputCls} max-w-full`}>
            <option value="">Todas las categorías</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <Segmented label="Importancia" value={abc} onChange={setAbc}
            options={[{ key: '', label: 'Todos' }, { key: 'A', label: 'A' }, { key: 'B', label: 'B' }, { key: 'C', label: 'C' }]} />
          <span className="text-[12px] text-gray-500 dark:text-white/50">{abc ? ABC_HELP[abc] : 'A: hacen el 80% de tu venta'}</span>
        </div>
        <p className="px-4 md:px-5 pb-3 text-[13px] text-gray-700 dark:text-white/75">
          <b className="font-semibold">{plural(shown.length, 'producto')}</b> · {fmtNum(total.qty)} unidades · {fmt(total.revenue)} en ventas · {fmt(total.profit)} de ganancia
        </p>
        <DataTable key={`${category}|${abc}`} rows={shown} rowKey={(p) => p.name} initialSort={{ key: 'revenue', desc: true }} minWidth={820}
          empty={rows.length === 0 ? NO_SALES : 'Ningún producto coincide'}
          columns={[
            { key: 'name', label: 'Producto', sort: (p) => p.name, render: (p) => (
              <div className="max-w-[170px] sm:max-w-[300px]">
                <p className="font-medium text-gray-900 dark:text-white truncate" title={p.name}>{p.name}</p>
                <p className="text-[11px] text-gray-500 dark:text-white/50">{p.category}<span className="sm:hidden"> · {plural(p.qty, 'unidad', 'unidades')}</span></p>
              </div>
            ) },
            { key: 'abc', label: 'Clase', wide: true, sort: (p) => p.abc, render: (p) => <span title={ABC_HELP[p.abc]} className="font-medium">{p.abc}</span> },
            { key: 'qty', label: 'Unidades', num: true, wide: true, sort: (p) => p.qty, render: (p) => fmtNum(p.qty) },
            { key: 'revenue', label: 'Ventas', num: true, sort: (p) => p.revenue, render: (p) => <span className="font-medium text-gray-900 dark:text-white">{fmt(p.revenue)}</span> },
            { key: 'delta', label: 'Cambio', num: true, wide: true, sort: (p) => p.delta, render: (p) => (p.delta === null ? <span title="No se vendió en el período anterior">nuevo</span> : <Delta value={p.delta} />) },
            { key: 'profit', label: 'Ganancia', num: true, wide: true, sort: (p) => p.profit, render: (p) => fmt(p.profit) },
            { key: 'margin', label: <span title={MARGIN_HELP}>Margen</span>, num: true, sort: (p) => p.margin, render: (p) => <Margin value={p.margin} /> },
            { key: 'share', label: '% de la venta', num: true, wide: true, sort: (p) => p.share, render: (p) => `${p.share.toFixed(1).replace('.', ',')}%` },
          ]} />
      </Panel>

      <Panel title="Se llevan juntos" subtitle="Sirve para armar packs o dejarlos cerca en la repisa"
        empty={together.length === 0 && 'Aún no hay productos que se repitan juntos lo suficiente. Prueba con un período más largo.'}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8">
          {together.slice(0, 8).map((p) => (
            <Row key={p.key} title={<>{p.from} <span className="text-gray-400 dark:text-white/40">+</span> {p.to}</>}
              detail={`El ${p.pct}% de las veces que se vende el primero, también llevan el segundo`} value={plural(p.count, 'vez', 'veces')} />
          ))}
        </div>
      </Panel>
    </>
  )
}

export function Hours({ r }) {
  const { pattern, now } = r
  if (now.count === 0) return <Panel empty={NO_SALES} />
  const days   = pattern.days.filter((d) => d.times > 0)
  const best   = [...days].sort((a, b) => b.value - a.value)[0]
  const slow   = [...days].filter((d) => d.value > 0).sort((a, b) => a.value - b.value)[0]
  const peak   = [...pattern.byHour].sort((a, b) => b.revenue - a.revenue)[0]
  return (
    <>
      <div className="kpis grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Kpi icon="star" label="Mejor día" value={best.label} hint={`${fmt(best.value)} en promedio`} />
        <Kpi icon="pause" label="Día más lento" value={slow.label} hint={`${fmt(slow.value)} en promedio`} />
        <Kpi icon="clock" label="Hora más fuerte" value={peak.label} hint={`${fmt(peak.revenue)} en ${plural(peak.count, 'venta')}`} />
      </div>
      {r.days < 14 && <Notice>Con menos de dos semanas, un solo día bueno cambia mucho el promedio. Elige 30 o 90 días para ver tu patrón real.</Notice>}
      <Panel title="Cuándo se vende" subtitle="Venta promedio por día y hora. Más intenso es más venta: sirve para definir turnos y horario">
        <Heatmap label="Venta promedio por día y hora" rows={pattern.days.map((d) => d.label)} cols={pattern.hours} values={pattern.grid} format={fmt} />
      </Panel>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Promedio por día de la semana">
          <BarList format={fmt} items={days} />
        </Panel>
        <Panel title="Ventas por hora" subtitle="Cantidad de transacciones">
          <ColumnChart label="Transacciones por hora" format={count} series={[{ name: 'Transacciones', color: 'var(--chart-1)' }]}
            points={pattern.byHour.map((h) => ({ label: h.label, values: [h.count] }))} />
        </Panel>
      </div>
    </>
  )
}

export function Inventory({ r, stock }) {
  const navigate = useNavigate()
  if (stock === false) return <Notice variant="error">No se pudo cargar el inventario. Revisa la conexión y recarga la página.</Notice>
  if (!stock) return <Spinner className="h-40" />
  const { noMovement, reorder, days } = r
  const value = stockValue(stock.products)
  const stuck = noMovement.reduce((a, p) => a + p.stock * (p.cost || 0), 0)
  const stuckPct = value.cost > 0 ? Math.round((stuck / value.cost) * 100) : 0
  return (
    <>
      <KpiGrid>
        <Kpi icon="box" label="Plata en mercadería" value={fmt(value.cost)} hint={`al costo, ${plural(value.items, 'producto')}`} />
        <Kpi icon="money" label="Si se vendiera todo" value={fmt(value.retail)} hint="a precio de venta" />
        <Kpi icon="pause" label="Detenido sin ventas" value={fmt(stuck)} hint={`${stuckPct}% del inventario`} />
        <Kpi icon="truck" label="Por reponer" value={days < 7 ? '—' : reorder.length} hint={days < 7 ? 'elige 7 días o más' : 'según lo que se vende'} />
      </KpiGrid>
      {value.noCost > 0 && <Notice>{plural(value.noCost, 'producto con stock no tiene costo registrado y no suma', 'productos con stock no tienen costo registrado y no suman')} en la plata en mercadería.</Notice>}

      <Panel flush title="Reposición sugerida" subtitle="Según lo vendido en este período; descuenta lo que ya viene en camino"
        action={reorder.length > 0 && <Button onClick={() => navigate('/compras?sugerido=1')}>Crear pedido sugerido</Button>}
        empty={days < 7 ? 'Elige un período de 7 días o más para calcularla' : reorder.length === 0 && 'Nada por reponer'}>
        <DataTable rows={reorder} rowKey={(x) => x.product.id} pageSize={10} initialSort={{ key: 'left', desc: false }} columns={[
          { key: 'name', label: 'Producto', sort: (x) => x.product.name, render: (x) => <span className="font-medium text-gray-900 dark:text-white">{x.product.name}</span> },
          { key: 'stock', label: 'Quedan', num: true, sort: (x) => x.product.stock || 0, render: (x) => (
            <>{fmtNum(x.product.stock)}{x.incoming > 0 && <p className="text-[11px] text-gray-500 dark:text-white/50">+{fmtNum(x.incoming)} en camino</p>}</>
          ) },
          { key: 'week', label: 'Por semana', num: true, wide: true, sort: (x) => x.soldPerWeek, render: (x) => fmtNum(x.soldPerWeek) },
          { key: 'left', label: 'Alcanza', num: true, sort: (x) => x.daysLeft, render: (x) => (x.daysLeft === null ? '—'
            : <Badge variant={x.daysLeft <= 3 ? 'danger' : x.daysLeft < 14 ? 'low' : 'ok'}>{plural(x.daysLeft, 'día')}</Badge>) },
          { key: 'units', label: 'Pedir', num: true, sort: (x) => x.units, render: (x) => <b className="font-semibold text-gray-900 dark:text-white">{fmtNum(x.units)}</b> },
          { key: 'supplier', label: 'Último proveedor', wide: true, sort: (x) => x.supplier, render: (x) => x.supplier || '—' },
        ]} />
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Panel flush className="lg:col-span-3" title="Sin movimiento" subtitle="Con stock y sin ventas en este período. Buenos candidatos para una promoción"
          empty={noMovement.length === 0 && 'Todos los productos tuvieron ventas'}>
          <DataTable rows={noMovement} pageSize={10} minWidth={460} initialSort={{ key: 'value', desc: true }} columns={[
            { key: 'name', label: 'Producto', sort: (p) => p.name, render: (p) => (
              <><p className="text-gray-900 dark:text-white">{p.name}</p><p className="text-[11px] text-gray-500 dark:text-white/50">{p.category || 'Sin categoría'}</p></>
            ) },
            { key: 'stock', label: 'Stock', num: true, sort: (p) => p.stock, render: (p) => fmtNum(p.stock) },
            { key: 'value', label: 'Plata detenida', num: true, sort: (p) => p.stock * (p.cost || 0) || null, render: (p) => (p.cost ? fmt(p.stock * p.cost) : '—') },
          ]} />
        </Panel>
        <Panel className="lg:col-span-2" title="Dónde está la plata" subtitle="Valor al costo por categoría" empty={value.byCategory.length === 0 && 'Sin costos registrados'}>
          <BarList format={fmt} items={value.byCategory.slice(0, 8)} />
        </Panel>
      </div>
    </>
  )
}

function Line({ label, value, strong, sign }) {
  return (
    <div className={`flex items-center justify-between gap-4 py-2.5 ${strong ? 'border-t border-black/[0.12] dark:border-white/[0.15] font-semibold text-gray-900 dark:text-white' : 'text-gray-700 dark:text-white/75'}`}>
      <span className="text-[13px]">{label}</span>
      <span className="text-[14px] tabular-nums">{sign && value > 0 ? '− ' : ''}{fmt(value)}</span>
    </div>
  )
}

// Los movimientos de caja se cargan solo al abrir esta pestaña
export function Result({ r }) {
  const navigate = useNavigate()
  const { now, from, to } = r
  const [entries, setEntries] = useState(null)
  const [error, setError]     = useState(false)
  useEffect(() => {
    let alive = true
    setEntries(null); setError(false)
    getCashflowByRange(from, to).then((e) => alive && setEntries(e)).catch((err) => { console.error(err); if (alive) setError(true) })
    return () => { alive = false }
  }, [from, to])

  if (error) return <Notice variant="error">No se pudieron cargar los gastos. Revisa la conexión y vuelve a elegir el período.</Notice>
  if (!entries) return <Spinner className="h-40" />

  const exp    = expensesOf(entries)
  const net    = now.revenue / 1.19
  const cost   = now.cost / 1.19
  const result = now.profit - exp.total
  const of     = (v) => (net > 0 ? `${Math.round((v / net) * 100)}% de la venta neta` : '')
  return (
    <>
      <div className="kpis grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Kpi icon="profit" label="Ganancia de las ventas" value={fmt(now.profit)} hint={of(now.profit)} />
        <Kpi icon="out" label="Gastos anotados" value={fmt(exp.total)} hint={of(exp.total)} />
        <Kpi icon="wallet" label={result >= 0 ? 'Te quedó' : 'Faltó'} value={fmt(result)} hint={of(result)} />
      </div>
      {exp.total === 0 && (
        <Notice>No hay gastos anotados en este período. Registra arriendo, sueldos y cuentas en Tesorería para saber cuánto queda de verdad.</Notice>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="De la venta a lo que queda" subtitle="Estimación con lo registrado en la app. No reemplaza a tu contabilidad">
          <Line label="Ventas con IVA" value={now.revenue} />
          <Line label="IVA (19%)" value={now.revenue - net} sign />
          <Line label="Ventas sin IVA" value={net} strong />
          <Line label="Costo de lo vendido, sin IVA" value={cost} sign />
          <Line label="Ganancia de las ventas" value={now.profit} strong />
          <Line label="Gastos anotados en Tesorería" value={exp.total} sign />
          <Line label="Resultado estimado" value={result} strong />
        </Panel>
        <Panel title="En qué se fue" subtitle="Gastos por categoría"
          action={<LinkButton onClick={() => navigate('/tesoreria')}>Anotar un gasto</LinkButton>}
          empty={exp.list.length === 0 && exp.excluded.length === 0 && 'Sin gastos anotados'}>
          <BarList format={fmt} color="var(--chart-2)" items={exp.list} />
          {exp.excluded.length > 0 && (
            <p className="text-[12px] text-gray-500 dark:text-white/50 mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
              No se restan: {exp.excluded.map((e) => `${e.label} ${fmt(e.value)}`).join(' y ')}. El costo de la mercadería ya se descuenta al venderla, y un retiro no es un gasto del negocio.
            </p>
          )}
        </Panel>
      </div>
    </>
  )
}
