import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getCashflowToday, getCashflowByRange, addCashEntry, createCashClose, getCashCloses, createCashOpen, getTodayCashOpen, localDate } from '../firebase/cashflow'
import { getAllSalesByRange, getSale, voidSale } from '../firebase/sales'
import { useAuth } from '../context/AuthContext'
import { Button, Badge, Notice, Modal, Chips, Field, inputCls } from '../components/ui'
import { Page, Panel, Kpi, KpiGrid, Tabs, LinkButton, DataTable } from '../components/ui/panels'
import { ColumnChart, BarList } from '../components/charts'
import CashCloseModal from './CashCloseModal'
import { fmt, fmtShort, fmtDate, fmtTime, plural } from '../lib/format'
import { matchesSearch } from '../lib/text'
import { downloadCSV } from '../lib/csv'
import { cashTimeline, UNIT_NAMES } from '../lib/analysis'
import { PAYMENT_METHODS, paymentLabel, salePayments, entryMethod, balanceByMethod } from '../lib/payments'
import DateRangePicker, { useDateRange } from '../components/DateRangePicker'

const EXPENSE_CATEGORIES = ['Mercadería', 'Insumos', 'Arriendo', 'Sueldos', 'Servicios básicos', 'Transporte', 'Retiro del dueño', 'Otro']

const VOID_REASONS = [
  'Error en el cobro', 'Producto incorrecto', 'Devolución del cliente',
  'Prueba / error de sistema', 'Otro',
]

function SaleDetailModal({ sale, onClose, onVoid }) {
  const [showVoid, setShowVoid]     = useState(false)
  const [voidReason, setVoidReason] = useState('')
  const [voiding, setVoiding]       = useState(false)
  const [error, setError]           = useState('')

  const date   = sale.createdAt?.toDate?.() || new Date()
  const ivaAmt = Math.round(sale.total * 19 / 119)

  const handleVoid = async () => {
    if (!voidReason) return
    setVoiding(true)
    try { await onVoid(sale.id, voidReason); onClose() }
    catch (err) { setError(err.message || 'No se pudo anular la venta'); setVoiding(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.7)' }}
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-md bg-white dark:bg-[#121a2b] rounded-2xl
        border border-black/[0.08] dark:border-white/[0.1] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4
          border-b border-black/[0.07] dark:border-white/[0.07]">
          <div>
            <h3 className="text-[13px] font-medium text-gray-900 dark:text-white">Detalle de venta</h3>
            <p className="text-[11px] text-gray-400 dark:text-white/30 mt-0.5">
              #{String(sale.receipt || sale.id).slice(-6)} ·{' '}
              {date.toLocaleDateString('es-CL')} {date.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
          <button onClick={onClose}
            className="w-7 h-7 rounded-lg bg-black/[0.05] dark:bg-white/[0.07]
              text-gray-500 dark:text-white/50 flex items-center justify-center text-sm">✕</button>
        </div>
        <div className="p-5 flex flex-col gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-white/30 mb-2">Productos</p>
            {sale.items?.map((item, i) => (
              <div key={i} className="flex items-center justify-between py-1.5
                border-b border-black/[0.04] dark:border-white/[0.04] last:border-none">
                <div>
                  <p className="text-[12px] text-gray-800 dark:text-white/80">{item.name}</p>
                  <p className="text-[10px] text-gray-400 dark:text-white/30">
                    {fmt(item.priceAtSale || item.price)} × {item.qty}
                    {item.discount ? ` · ${item.discount}% desc.` : ''}
                    {item.unit && item.unit !== 'unidad' ? ` · ${item.unit}` : ''}
                  </p>
                </div>
                <span className="text-[12px] font-medium text-gray-900 dark:text-white tabular-nums">
                  {fmt(item.subtotal)}
                </span>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-1.5 pt-3 border-t border-black/[0.07] dark:border-white/[0.07]">
            <div className="flex justify-between text-[12px]">
              <span className="text-gray-500 dark:text-white/40">IVA 19% incluido</span>
              <span className="text-gray-500 dark:text-white/40 tabular-nums">{fmt(ivaAmt)}</span>
            </div>
            <div className="flex justify-between text-[14px] font-semibold pt-1
              border-t border-black/[0.07] dark:border-white/[0.07]">
              <span className="text-gray-900 dark:text-white">Total</span>
              <span className="text-gray-900 dark:text-white tabular-nums">{fmt(sale.total)}</span>
            </div>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-black/[0.07] dark:border-white/[0.07]">
            <div className="flex gap-1.5 flex-wrap">
              {salePayments(sale).map((p) => (
                <Badge key={p.method} variant="ok">
                  {paymentLabel(p.method)}{sale.payments?.length > 1 ? ` ${fmt(p.amount)}` : ''}
                </Badge>
              ))}
            </div>
          </div>
          {sale.status !== 'void' ? (
            <div className="pt-2 border-t border-black/[0.07] dark:border-white/[0.07]">
              {!showVoid ? (
                <button onClick={() => setShowVoid(true)}
                  className="text-[12px] text-red-400 hover:text-red-500 transition-colors">
                  Anular esta venta
                </button>
              ) : (
                <div className="flex flex-col gap-2">
                  <p className="text-[12px] font-medium text-gray-700 dark:text-white/70">¿Por qué se anula?</p>
                  <div className="flex flex-col gap-1">
                    {VOID_REASONS.map((r) => (
                      <button key={r} onClick={() => setVoidReason(r)}
                        className={`h-8 rounded-lg text-[12px] text-left px-3 transition-all ${
                          voidReason === r ? 'text-white' : 'bg-black/[0.04] dark:bg-white/[0.05] text-gray-600 dark:text-white/50 border border-black/[0.08] dark:border-white/[0.08]'
                        }`}
                        style={voidReason === r ? { background: 'linear-gradient(135deg,#ef4444,#dc2626)' } : {}}>
                        {r}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2 mt-1">
                    <button onClick={() => { setShowVoid(false); setVoidReason('') }}
                      className="flex-1 h-8 rounded-lg text-[12px] bg-black/[0.04] dark:bg-white/[0.05]
                        text-gray-500 dark:text-white/40 border border-black/[0.08] dark:border-white/[0.08]">
                      Cancelar
                    </button>
                    <button onClick={handleVoid} disabled={!voidReason || voiding}
                      className="flex-1 h-8 rounded-lg text-[12px] font-medium text-white disabled:opacity-50"
                      style={{ background: 'linear-gradient(135deg,#ef4444,#dc2626)' }}>
                      {voiding ? 'Anulando...' : 'Confirmar anulación'}
                    </button>
                  </div>
                  {error && <Notice variant="error">{error}</Notice>}
                  <p className="text-[11px] text-gray-400 dark:text-white/30 text-center">
                    Se devolverá el stock y se registrará un egreso en caja
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/20">
              <p className="text-[12px] text-red-500 dark:text-red-400 font-medium">Venta anulada</p>
              {sale.voidReason && <p className="text-[11px] text-red-400/70 mt-0.5">Motivo: {sale.voidReason}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function CloseDiff({ value }) {
  const [label, tone] = value === 0 ? ['Exacto', 'text-emerald-700 dark:text-emerald-400']
    : value > 0 ? ['Sobra', 'text-blue-600 dark:text-blue-400'] : ['Falta', 'text-amber-700 dark:text-amber-400']
  return (
    <span className={`text-right ${tone}`}>
      <span className="block text-[13px] font-semibold tabular-nums">{value > 0 ? '+' : ''}{fmt(value)}</span>
      <span className="block text-[11px]">{label}</span>
    </span>
  )
}

function OpenCashForm({ onConfirm, onCancel }) {
  const [amount, setAmount] = useState('')
  const [notes, setNotes]   = useState('')
  const [saving, setSaving] = useState(false)

  const [error, setError]   = useState('')

  const handleConfirm = async () => {
    if (!amount || Number(amount) < 0) return
    setSaving(true); setError('')
    try {
      await onConfirm(Number(amount), notes)
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar. Revisa la conexión e intenta de nuevo.')
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">
          Fondo inicial (CLP) *
        </label>
        <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)}
          placeholder="Ej: 20000" autoFocus
          className="h-10 rounded-xl px-3 text-sm bg-black/[0.04] dark:bg-white/[0.05]
            border border-black/[0.08] dark:border-white/[0.08]
            text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25
            focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">
          Notas (opcional)
        </label>
        <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="Ej: Fondo que quedó de ayer"
          className="h-9 rounded-xl px-3 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
            border border-black/[0.08] dark:border-white/[0.08]
            text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25
            focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
      </div>
      {error && <Notice variant="error">{error}</Notice>}
      <div className="flex gap-2 mt-2">
        <button onClick={onCancel}
          className="flex-1 h-9 rounded-xl text-[12px] font-medium
            bg-black/[0.04] dark:bg-white/[0.05] text-gray-600 dark:text-white/50
            border border-black/[0.08] dark:border-white/[0.08]">
          Cancelar
        </button>
        <button onClick={handleConfirm} disabled={!amount || saving}
          className="flex-1 h-9 rounded-xl text-[12px] font-medium text-white disabled:opacity-50"
          style={{ background: 'linear-gradient(135deg,#0b4f9e,#1f8ad6)' }}>
          {saving ? 'Guardando...' : 'Registrar apertura'}
        </button>
      </div>
    </div>
  )
}

export default function Treasury() {
  const { user }                = useAuth()
  const dateRange               = useDateRange('today')
  const [entries, setEntries]   = useState([])
  const [todayEntries, setTodayEntries] = useState([]) // para el cierre, siempre de hoy
  const [sales, setSales]       = useState([])
  const [closes, setCloses]     = useState([])
  const [amount, setAmount]     = useState('')
  const [concept, setConcept]   = useState('')
  const [type, setType]         = useState('out')
  const [method, setMethod]     = useState('cash')
  const [category, setCategory] = useState('')
  const [error, setError]       = useState('')
  const [saving, setSaving]     = useState(false)
  const [selectedSale, setSelectedSale] = useState(null)
  const [params, setParams]             = useSearchParams()
  const saleParam = params.get('venta') // viene del buscador general
  useEffect(() => {
    if (!saleParam) return
    getSale(saleParam).then(setSelectedSale).catch(console.error)
    setParams({}, { replace: true })
  }, [saleParam])
  const [showClose, setShowClose]       = useState(false)
  const [showOpen, setShowOpen]         = useState(false)
  const [cashOpen, setCashOpen]         = useState(null)
  const [activeTab, setActiveTab]       = useState(() => (params.get('ver') === 'ventas' ? 'sales' : 'movements'))
  const [range, setRange]               = useState(null) // el de los datos en pantalla
  const [search, setSearch]             = useState('')
  const [flow, setFlow]                 = useState('') // '', 'in', 'out'

  const request = useRef(0)
  const load = async () => {
    const id = ++request.current // si se cambia de período rápido, vale el último
    const { from, to } = dateRange.getRange()
    try {
      const [e, t, s, c, o] = await Promise.all([
        getCashflowByRange(from, to),
        getCashflowToday(),
        getAllSalesByRange(from, to), // con anuladas: se muestran tachadas
        getCashCloses(),
        getTodayCashOpen(),
      ])
      if (id !== request.current) return
      // Los de $0 son ajustes de stock antiguos: ahora viven en Inventario
      setEntries(e.filter((x) => x.amount > 0)); setTodayEntries(t); setSales(s); setCloses(c); setCashOpen(o); setRange({ from, to })
      setError('')
    } catch (err) {
      console.error(err)
      setError('No se pudieron cargar los datos de caja. Revisa la conexión y recarga la página.')
    }
  }

  useEffect(() => { load() }, [dateRange.preset])

  const inflows    = entries.filter((e) => e.type === 'in').reduce((a, e) => a + e.amount, 0)
  const outflows   = entries.filter((e) => e.type === 'out').reduce((a, e) => a + e.amount, 0)
  const isVoid     = (s) => s.status === 'void'
  const salesTotal = sales.filter((s) => !isVoid(s)).reduce((a, s) => a + s.total, 0)
  const voidCount  = sales.filter(isVoid).length
  const byMethod   = balanceByMethod(entries)
  const byExpense  = {}
  entries.filter((e) => e.type === 'out' && !e.saleId).forEach((e) => {
    const key = e.category || 'Sin categoría'
    byExpense[key] = (byExpense[key] || 0) + e.amount
  })

  // Efectivo esperado en el cajón = fondo inicial + movimientos de HOY que tocan efectivo.
  // Los movimientos manuales antiguos no guardaban medio de pago: eran efectivo.
  // Las ventas ya generan su propio ingreso en cashflow, así que no se suman aparte.
  const cashNet       = todayEntries.filter((e) => entryMethod(e) === 'cash')
    .reduce((a, e) => a + (e.type === 'in' ? e.amount : -e.amount), 0)
  const fondoInicial  = cashOpen?.amount || 0
  const expectedCash  = fondoInicial + cashNet

  const handleAdd = async () => {
    if (!(Number(amount) > 0) || !concept.trim()) return
    setSaving(true); setError('')
    try {
      await addCashEntry({
        type, amount: Number(amount), concept: concept.trim(), userId: user.uid, paymentMethod: method,
        category: type === 'out' ? category || null : null,
      })
      setAmount(''); setConcept(''); setCategory('')
      await load()
    } catch (err) {
      console.error(err)
      setError('No se pudo registrar el movimiento. Revisa la conexión e intenta de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  const handleVoid = async (saleId, reason) => {
    await voidSale({ saleId, reason, userId: user.uid })
    await load()
  }

  const handleCashOpen = async (amount, notes) => {
    await createCashOpen({ amount, userId: user.uid, notes })
    setShowOpen(false)
    await load()
  }

  const handleCashClose = async (actualCash, notes, denominations) => {
    await createCashClose({ expectedCash, actualCash, userId: user.uid, notes, denominations })
    setShowClose(false)
    await load()
  }

  const closedToday = closes.find((c) => c.date === localDate())
  const lastClose   = closes[0]
  const isToday     = dateRange.preset === 'today'
  const line        = range && cashTimeline(entries, range.from, range.to)
  const expenses    = Object.entries(byExpense).map(([key, value]) => ({ key, label: key, value })).sort((a, b) => b.value - a.value)
  const expenseSum  = expenses.reduce((a, e) => a + e.value, 0)
  const shownMoves  = entries.filter((e) => (!flow || e.type === flow) && matchesSearch(search, e.concept, e.category, paymentLabel(entryMethod(e))))
  const shownSales  = sales.filter((x) => matchesSearch(search, paymentLabel(x.paymentMethod), String(x.receipt || x.id).slice(-6), ...(x.items || []).map((i) => i.name)))
  const time        = (x) => x.createdAt?.toMillis?.() || 0
  const when        = (x) => <span className="whitespace-nowrap">{!isToday && `${fmtDate(x.createdAt)} · `}{fmtTime(x.createdAt)}</span>

  // Un movimiento de venta o de anulación abre la venta. Si la venta es de otro
  // período no está cargada, y se busca
  const openSale = async (entry) => {
    const loaded = sales.find((x) => x.id === entry.saleId)
    if (loaded) return setSelectedSale(loaded)
    try {
      const sale = await getSale(entry.saleId)
      if (!sale) throw new Error('Venta no encontrada')
      setSelectedSale(sale); setError('')
    } catch (err) {
      console.error(err)
      setError('No se pudo abrir la venta. Revisa la conexión e inténtalo de nuevo.')
    }
  }

  const exportMoves = () => downloadCSV('movimientos_caja.csv', [
    ['Fecha', 'Hora', 'Tipo', 'Concepto', 'Categoría', 'Medio de pago', 'Monto'],
    ...shownMoves.map((e) => [fmtDate(e.createdAt), fmtTime(e.createdAt), e.type === 'in' ? 'Ingreso' : 'Egreso', e.concept, e.category || '', paymentLabel(entryMethod(e)), e.type === 'in' ? e.amount : -e.amount]),
  ])

  return (
    <Page title="Tesorería" subtitle="El dinero que entra, el que sale y el que debería estar en el cajón"
      actions={<>
        <DateRangePicker
          preset={dateRange.preset} setPreset={dateRange.setPreset}
          customFrom={dateRange.customFrom} setCustomFrom={dateRange.setCustomFrom}
          customTo={dateRange.customTo} setCustomTo={dateRange.setCustomTo}
          onApply={load}
        />
        {!cashOpen && isToday && <Button onClick={() => setShowOpen(true)}>Apertura de caja</Button>}
        <Button onClick={() => setShowClose(true)} variant="secondary">Cierre de caja</Button>
      </>}>

      {error && <Notice variant="error">{error}</Notice>}
      {isToday && !cashOpen && range && (
        <Notice className="flex items-center justify-between flex-wrap gap-2">
          <span>Sin apertura registrada hoy: el cierre no considerará fondo inicial.</span>
          <button onClick={() => setShowOpen(true)} className="font-semibold underline">Registrar ahora</button>
        </Notice>
      )}

      <KpiGrid>
        {isToday
          ? <Kpi icon="wallet" label="Debería haber en el cajón" value={fmt(expectedCash)}
              hint={cashOpen ? `con ${fmt(fondoInicial)} de fondo${cashOpen.notes ? ` (${cashOpen.notes})` : ''}` : 'sin fondo inicial'} />
          : <Kpi icon="wallet" label="Entró menos salió" value={fmt(inflows - outflows)} hint="en el período" />}
        <Kpi icon="receipt" label="Ventas" value={fmt(salesTotal)} hint={`${plural(sales.length - voidCount, 'venta')}${voidCount > 0 ? `, ${plural(voidCount, 'anulada')}` : ''}`} />
        <Kpi icon="in" label="Ingresos" value={fmt(inflows)} hint="ventas y otros" />
        <Kpi icon="out" label="Egresos" value={fmt(outflows)} hint="gastos y anulaciones" />
      </KpiGrid>

      <div className={`grid grid-cols-1 gap-4 items-start ${isToday ? '' : 'lg:grid-cols-3'}`}>
        {!isToday && line && (
          <Panel title={`Entradas y salidas ${UNIT_NAMES[line.unit]}`} className="lg:col-span-2" empty={entries.length === 0 && 'Sin movimientos en este período'}>
            <ColumnChart label="Ingresos y egresos" format={fmt} formatAxis={fmtShort} points={line.points}
              series={[{ name: 'Ingresos', color: 'var(--chart-1)' }, { name: 'Egresos', color: 'var(--chart-2)' }]} />
          </Panel>
        )}
        <Panel title="Saldo por medio de pago" subtitle="Solo el efectivo está en el cajón">
          <div className={`grid gap-x-4 gap-y-4 ${isToday ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-2'}`}>
            {PAYMENT_METHODS.map((m) => (
              <div key={m.key}>
                <p className="text-[12px] text-gray-500 dark:text-white/50">{m.label}</p>
                <p className="text-[18px] font-semibold text-gray-900 dark:text-white mt-0.5">{fmt(byMethod[m.key])}</p>
              </div>
            ))}
          </div>
          {lastClose && (
            <div className="flex items-center justify-between gap-3 mt-4 pt-4 border-t border-black/[0.07] dark:border-white/[0.08]">
              <div>
                <p className="text-[13px] text-gray-800 dark:text-white/85">Último cierre · {lastClose.date.split('-').reverse().join('-')}</p>
                {lastClose.notes && <p className="text-[11px] text-gray-500 dark:text-white/50">{lastClose.notes}</p>}
              </div>
              <CloseDiff value={lastClose.difference} />
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <Panel flush className="order-2 lg:order-1">
          <div className="px-4 md:px-5 pt-4">
            <Tabs value={activeTab} onChange={setActiveTab} options={[
              { key: 'movements', label: `Movimientos (${entries.length})` },
              { key: 'sales',     label: `Ventas (${sales.length - voidCount})` },
              { key: 'closes',    label: `Cierres (${closes.length})` },
            ]} />
          </div>
          {activeTab !== 'closes' && (
            <div className="flex flex-wrap items-center gap-2 px-4 md:px-5 py-4">
              <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar" className={`${inputCls} w-full sm:w-64`}
                placeholder={activeTab === 'sales' ? 'Buscar producto o N° de venta...' : 'Buscar concepto o categoría...'} />
              {activeTab === 'movements' && <>
                <Chips value={flow} onChange={setFlow} options={[{ key: '', label: 'Todos' }, { key: 'in', label: 'Ingresos' }, { key: 'out', label: 'Egresos' }]} />
                <LinkButton className="sm:ml-auto" onClick={exportMoves}>↓ Exportar</LinkButton>
              </>}
            </div>
          )}

          {activeTab === 'movements' && (
            <DataTable key={`m${flow}`} rows={shownMoves} minWidth={520} onRow={openSale} canOpen={(e) => Boolean(e.saleId)} empty={entries.length === 0 ? 'Sin movimientos' : 'Ningún movimiento coincide'} columns={[
              { key: 'concept', label: 'Concepto', sort: (e) => e.concept || '', render: (e) => (
                <>{e.saleId
                  ? <button onClick={(ev) => { ev.stopPropagation(); openSale(e) }} title="Ver lo que se vendió" className="text-left font-medium text-indigo-600 dark:text-indigo-400 hover:underline">{e.concept}</button>
                  : <p className="text-gray-900 dark:text-white">{e.concept}</p>}
                  {e.category && <p className="text-[11px] text-gray-500 dark:text-white/50">{e.category}</p>}
                  <p className="sm:hidden text-[11px] text-gray-500 dark:text-white/50">{paymentLabel(entryMethod(e))} · {when(e)}</p></>
              ) },
              { key: 'method', label: 'Medio', wide: true, sort: (e) => paymentLabel(entryMethod(e)), render: (e) => paymentLabel(entryMethod(e)) },
              { key: 'time', label: isToday ? 'Hora' : 'Fecha', wide: true, sort: time, render: when },
              { key: 'amount', label: 'Monto', num: true, sort: (e) => (e.type === 'in' ? e.amount : -e.amount), render: (e) => (
                <span className={`font-medium ${e.type === 'in' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{e.type === 'in' ? '+' : '−'}{fmt(e.amount)}</span>
              ) },
            ]} />
          )}

          {activeTab === 'sales' && (
            <DataTable key="s" rows={shownSales} minWidth={560} onRow={setSelectedSale} empty={sales.length === 0 ? 'Sin ventas' : 'Ninguna venta coincide'} columns={[
              { key: 'items', label: 'Venta', render: (x) => (
                <div className="max-w-[170px] sm:max-w-[320px]">
                  <p className={`truncate text-gray-900 dark:text-white ${isVoid(x) ? 'line-through opacity-50' : ''}`}>{x.items?.map((i) => i.name).join(', ') || 'Venta'}</p>
                  <p className="text-[11px] text-gray-500 dark:text-white/50">{isVoid(x) && <b className="text-red-600 dark:text-red-400">Anulada · </b>}#{String(x.receipt || x.id).slice(-6)}<span className="sm:hidden"> · {when(x)}</span></p>
                </div>
              ) },
              { key: 'method', label: 'Pago', wide: true, sort: (x) => paymentLabel(x.paymentMethod), render: (x) => paymentLabel(x.paymentMethod) },
              { key: 'time', label: isToday ? 'Hora' : 'Fecha', wide: true, sort: time, render: when },
              { key: 'total', label: 'Total', num: true, sort: (x) => x.total, render: (x) => <span className={`font-medium ${isVoid(x) ? 'line-through opacity-50' : 'text-gray-900 dark:text-white'}`}>{fmt(x.total)}</span> },
              { key: 'open', label: '', wide: true, render: (x) => <button onClick={(ev) => { ev.stopPropagation(); setSelectedSale(x) }} className="text-[12px] font-medium text-indigo-600 dark:text-indigo-400 whitespace-nowrap">{isVoid(x) ? 'Ver' : 'Ver o anular'}</button> },
            ]} />
          )}

          {activeTab === 'closes' && (
            <div className="pt-4">
              <DataTable key="c" rows={closes} minWidth={520} empty="Sin cierres registrados. Haz el primero con el botón de arriba." columns={[
                { key: 'date', label: 'Día', sort: (c) => c.date, render: (c) => (
                  <><p className="font-medium text-gray-900 dark:text-white whitespace-nowrap">{c.date.split('-').reverse().join('-')}</p>{c.notes && <p className="text-[11px] text-gray-500 dark:text-white/50">{c.notes}</p>}</>
                ) },
                { key: 'expected', label: 'Esperado', num: true, wide: true, sort: (c) => c.expectedCash, render: (c) => fmt(c.expectedCash) },
                { key: 'actual', label: 'Contado', num: true, sort: (c) => c.actualCash, render: (c) => fmt(c.actualCash) },
                { key: 'diff', label: 'Diferencia', num: true, sort: (c) => c.difference, render: (c) => <CloseDiff value={c.difference} /> },
              ]} />
            </div>
          )}
        </Panel>

        <div className="order-1 lg:order-2 flex flex-col gap-4">
          <Panel title="Registrar movimiento" subtitle="Las ventas se anotan solas">
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-1.5">
                {[{ key: 'out', label: 'Egreso' }, { key: 'in', label: 'Ingreso' }].map((t) => (
                  <button key={t.key} onClick={() => setType(t.key)} aria-pressed={type === t.key}
                    className={`h-9 rounded-xl text-[13px] font-medium border transition-colors ${
                      type !== t.key ? 'bg-black/[0.04] dark:bg-white/[0.05] text-gray-500 dark:text-white/50 border-black/[0.08] dark:border-white/[0.08]'
                        : t.key === 'in' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                          : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/25'
                    }`}>
                    {t.label}
                  </button>
                ))}
              </div>
              <Field label="Monto"><input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Ej: 15000" className={`${inputCls} w-full`} /></Field>
              <Field label="Concepto"><input type="text" value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="Ej: Compra de resmas" className={`${inputCls} w-full`} /></Field>
              <Field label="Medio de pago">
                <select value={method} onChange={(e) => setMethod(e.target.value)} className={`${inputCls} w-full`}>
                  {PAYMENT_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
              </Field>
              {type === 'out' && (
                <Field label="Categoría del gasto">
                  <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputCls} w-full`}>
                    <option value="">Sin categoría</option>
                    {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </Field>
              )}
              <Button onClick={handleAdd} disabled={!amount || !concept || saving} className="w-full">{saving ? 'Guardando...' : 'Registrar'}</Button>
            </div>
          </Panel>

          {expenses.length > 0 && (
            <Panel title="Gastos por categoría" subtitle={`${fmt(expenseSum)} en total`}>
              <BarList format={fmt} color="var(--chart-2)" items={expenses} />
            </Panel>
          )}
        </div>
      </div>

      {showOpen && (
        <Modal title="Apertura de caja" subtitle="Dinero con que se abre la caja hoy (fondo de cambio)"
          onClose={() => setShowOpen(false)} size="max-w-sm">
          <OpenCashForm onConfirm={handleCashOpen} onCancel={() => setShowOpen(false)} />
        </Modal>
      )}

      {selectedSale && (
        <SaleDetailModal
          sale={selectedSale}
          onClose={() => setSelectedSale(null)}
          onVoid={handleVoid}
        />
      )}

      {showClose && (
        <CashCloseModal
          expectedCash={expectedCash}
          previousClose={closedToday}
          onConfirm={handleCashClose}
          onCancel={() => setShowClose(false)}
        />
      )}
    </Page>
  )
}
