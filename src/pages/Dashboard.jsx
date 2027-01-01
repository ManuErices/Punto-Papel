import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getSalesByRange, subscribeSalesToday } from '../firebase/sales'
import { getProducts, isLowStock } from '../firebase/products'
import { getCashflowToday, getTodayCashOpen } from '../firebase/cashflow'
import { getPurchases } from '../firebase/purchases'
import { getSettings, saveSettings } from '../firebase/settings'
import { useAuth } from '../context/AuthContext'
import { Badge, Button, Notice, Spinner, inputCls } from '../components/ui'
import { Page, Panel, Kpi, KpiGrid, Delta, Row, LinkButton } from '../components/ui/panels'
import { ColumnChart } from '../components/charts'
import { fmt, fmtShort, fmtTime, plural } from '../lib/format'
import { paymentLabel, balanceByMethod } from '../lib/payments'
import { isOpenPurchase } from '../lib/purchaseStatus'
import { summarize, change } from '../lib/reportStats'

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

const REFRESH_MS = 5 * 60 * 1000
const WEEK_MS    = 7 * 24 * 60 * 60 * 1000

const sumTotal = (sales) => sales.reduce((a, s) => a + s.total, 0)

// Total por día de los 7 días que terminan hace `offset` días
const weekByDay = (sales, offset) => Array.from({ length: 7 }, (_, i) => {
  const d = new Date(); d.setDate(d.getDate() - (offset + 6 - i)); d.setHours(0, 0, 0, 0)
  const total = sumTotal(sales.filter((s) => s.createdAt?.toDate?.().toDateString() === d.toDateString()))
  return { label: DAY_NAMES[d.getDay()], total, date: d }
})

export default function Dashboard() {
  const navigate                    = useNavigate()
  const { isAdmin }                 = useAuth()
  const [day, setDay]               = useState(() => new Date().toDateString())
  const [salesToday, setSalesToday] = useState(null) // en vivo
  const [data, setData]             = useState(null)
  const [error, setError]           = useState(false)
  const [dailyGoal, setDailyGoal]   = useState(0)
  const [editingGoal, setEditingGoal] = useState(false)
  const [goalInput, setGoalInput]   = useState('')
  const [goalError, setGoalError]   = useState(false)

  // Las ventas de hoy llegan solas; al cambiar de día se vuelve a suscribir
  useEffect(() => subscribeSalesToday(setSalesToday, (err) => { console.error(err); setError(true) }), [day])

  // Lo demás se refresca cada 5 minutos y al volver a la pestaña
  useEffect(() => {
    let alive = true
    let last  = 0
    const load = async () => {
      last = Date.now()
      try {
        const from = new Date(); from.setDate(from.getDate() - 13); from.setHours(0, 0, 0, 0)
        const to   = new Date(); to.setHours(0, 0, 0, 0)
        const [sales, products, cashflow, cashOpen, purchases] = await Promise.all([
          getSalesByRange(from, new Date(to - 1)), getProducts(), getCashflowToday(), getTodayCashOpen(),
          isAdmin ? getPurchases() : [],
        ])
        if (!alive) return
        setData({ sales, products, cashflow, cashOpen, purchases })
        setDay(new Date().toDateString())
        setError(false)
      } catch (err) {
        console.error(err)
        if (alive) setError(true)
      }
    }
    const onVisible = () => { if (!document.hidden && Date.now() - last > 60000) load() }
    load()
    const timer = setInterval(load, REFRESH_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
    // La cantidad de ventas cambia el efectivo y el stock
  }, [isAdmin, salesToday?.length])

  useEffect(() => {
    // La meta antigua quedaba guardada solo en este navegador
    const local = Number(localStorage.getItem('pp-daily-goal') || 0)
    getSettings().then((cfg) => setDailyGoal(cfg.dailyGoal ?? local)).catch(() => setDailyGoal(local))
  }, [])

  const saveGoal = async (val) => {
    const n = Number(val)
    if (!(n >= 0)) return
    setGoalError(false)
    try {
      await saveSettings({ dailyGoal: n })
      setDailyGoal(n); setEditingGoal(false)
    } catch (err) {
      console.error(err)
      setGoalError(true)
    }
  }

  if (!data || !salesToday) {
    return error
      ? <Notice variant="error">No se pudieron cargar los datos. Revisa la conexión: se volverá a intentar en unos minutos, o recarga la página.</Notice>
      : <Spinner className="h-64" />
  }

  const thisWeek      = weekByDay([...data.sales, ...salesToday], 0)
  const lastWeek      = weekByDay(data.sales, 7)
  const totalHoy      = sumTotal(salesToday)
  const avgTicket     = salesToday.length ? Math.round(totalHoy / salesToday.length) : 0
  const totalThisWeek = thisWeek.reduce((a, d) => a + d.total, 0)
  const totalLastWeek = lastWeek.reduce((a, d) => a + d.total, 0)
  const weekDelta     = change(totalThisWeek, totalLastWeek)
  // Hoy se compara con el mismo día de la semana pasada HASTA esta hora
  const weekAgo       = new Date(Date.now() - WEEK_MS)
  const sameTime      = sumTotal(data.sales.filter((s) => {
    const d = s.createdAt?.toDate?.()
    return d?.toDateString() === weekAgo.toDateString() && d <= weekAgo
  }))
  const todayDelta    = change(totalHoy, sameTime)

  const cash      = balanceByMethod(data.cashflow)
  const drawer    = cash.cash + (data.cashOpen?.amount || 0)
  const digital   = cash.debit + cash.credit + cash.transfer
  const lowStock  = data.products.filter(isLowStock).sort((a, b) => a.stock - b.stock)
  const noPrice   = data.products.filter((p) => !p.price).length
  const toReceive = data.purchases.filter(isOpenPurchase).length

  const pending = [
    !data.cashOpen && { text: 'La caja de hoy no está abierta', action: 'Abrir caja', to: '/tesoreria' },
    toReceive > 0 && { text: `${plural(toReceive, 'pedido')} por recibir`, action: 'Ver pedidos', to: '/compras?estado=abiertas' },
    noPrice > 0 && { text: `${plural(noPrice, 'producto')} sin precio de venta`, action: isAdmin ? 'Poner precios' : 'Ver', to: '/inventario?filtro=sin-precio' },
    lowStock.length > 0 && { text: `${plural(lowStock.length, 'producto')} con stock bajo`, action: isAdmin ? 'Pedido sugerido' : 'Ver', to: isAdmin ? '/compras?sugerido=1' : '/inventario?filtro=bajo' },
  ].filter(Boolean)

  const dateStr  = new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })
  const best     = [...thisWeek].sort((a, b) => b.total - a.total)[0]
  const topToday = [...summarize(salesToday).byProduct].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 5)
  const goalPct  = dailyGoal > 0 ? Math.round((totalHoy / dailyGoal) * 100) : 0
  const goalMet  = dailyGoal > 0 && totalHoy >= dailyGoal

  return (
    <Page title="Dashboard" subtitle={`${dateStr[0].toUpperCase()}${dateStr.slice(1)} · San Fernando`}
      actions={<Button onClick={() => navigate('/pos')}>+ Nueva venta</Button>}>

      {error && <Notice>No se pudo actualizar: los números pueden estar atrasados.</Notice>}

      <KpiGrid>
        <Kpi icon="money" label="Ventas hoy" value={fmt(totalHoy)} delta={todayDelta} hint={todayDelta !== null ? 'vs. hace una semana a esta hora' : 'sin comparación aún'} />
        <Kpi icon="receipt" label="Transacciones" value={salesToday.length} hint="hoy" />
        <Kpi icon="ticket" label="Ticket promedio" value={fmt(avgTicket)} hint="hoy, por venta" />
        <Kpi icon="wallet" label="Efectivo en caja" value={fmt(drawer)} hint={`más ${fmt(digital)} en tarjeta y transferencia`} />
      </KpiGrid>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2 flex flex-col gap-4 min-w-0">
          <Panel title="Últimos 7 días" subtitle="Comparados con los 7 anteriores"
            action={
              <div className="text-right">
                <p className="text-[18px] font-semibold text-gray-900 dark:text-white">{fmt(totalThisWeek)}</p>
                <p className="flex items-center justify-end gap-1.5 text-[11px] text-gray-500 dark:text-white/50 mt-0.5">
                  <Delta value={weekDelta} /> antes {fmt(totalLastWeek)}
                </p>
              </div>
            }>
            <ColumnChart label="Ventas de los últimos 7 días" format={fmt} formatAxis={fmtShort}
              series={[{ name: 'Semana anterior', color: 'var(--chart-muted)' }, { name: 'Esta semana', color: 'var(--chart-1)' }]}
              points={thisWeek.map((d, i) => ({
                label: i === 6 ? 'Hoy' : d.label, values: [lastWeek[i].total, d.total],
                title: d.date.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }),
              }))} />
            {best.total > 0 && (
              <p className="text-[12px] text-gray-600 dark:text-white/60 mt-3">
                Mejor día: <b className="font-semibold">{best.date.toLocaleDateString('es-CL', { weekday: 'long' })}</b> con {fmt(best.total)} · {thisWeek.filter((d) => d.total > 0).length} de 7 días con ventas
              </p>
            )}
          </Panel>

          <Panel title="Últimas ventas de hoy" empty={salesToday.length === 0 && 'Sin ventas registradas hoy'}
            action={salesToday.length > 0 && <LinkButton onClick={() => navigate('/tesoreria?ver=ventas')}>Ver todas ({salesToday.length})</LinkButton>}>
            {salesToday.slice(0, 6).map((sale) => (
              <Row key={sale.id} title={sale.items?.map((i) => i.name).join(', ') || '—'}
                detail={`${fmtTime(sale.createdAt)} · ${paymentLabel(sale.paymentMethod)}`} value={fmt(sale.total)} />
            ))}
          </Panel>
        </div>

        <div className="flex flex-col gap-4 min-w-0">
          <Panel title="Meta del día"
            action={isAdmin && !editingGoal && (
              <LinkButton onClick={() => { setGoalInput(String(dailyGoal || '')); setEditingGoal(true) }}>{dailyGoal > 0 ? 'Cambiar' : 'Poner meta'}</LinkButton>
            )}>
            {editingGoal ? (
              <div className="flex items-center gap-2">
                <input type="number" value={goalInput} onChange={(e) => setGoalInput(e.target.value)} aria-label="Meta diaria"
                  onKeyDown={(e) => e.key === 'Enter' && saveGoal(goalInput)} placeholder="Ej: 50000" autoFocus className={`${inputCls} flex-1 min-w-0`} />
                <Button onClick={() => saveGoal(goalInput)}>Guardar</Button>
                <Button variant="secondary" onClick={() => setEditingGoal(false)}>Cancelar</Button>
              </div>
            ) : dailyGoal > 0 ? (
              <>
                <div className="flex items-baseline justify-between gap-2 mb-2">
                  <span className="text-[24px] leading-none font-semibold text-gray-900 dark:text-white">{goalPct}%</span>
                  <span className="text-[12px] text-gray-500 dark:text-white/50">{fmt(totalHoy)} de {fmt(dailyGoal)}</span>
                </div>
                <div className="h-2.5 rounded-full bg-black/[0.07] dark:bg-white/[0.1] overflow-hidden">
                  <div className={`h-full rounded-full transition-all duration-500 ${goalMet ? 'bg-emerald-500' : ''}`}
                    style={{ width: `${Math.min(100, goalPct)}%`, ...(goalMet ? {} : { background: 'var(--chart-1)' }) }} />
                </div>
                <p className={`text-[12px] mt-2 ${goalMet ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-gray-500 dark:text-white/50'}`}>
                  {goalMet ? '✓ ¡Meta cumplida!' : `Faltan ${fmt(dailyGoal - totalHoy)}`}
                </p>
              </>
            ) : <p className="text-[13px] text-gray-500 dark:text-white/50">Sin meta configurada</p>}
            {goalError && <Notice variant="error" className="mt-3">No se pudo guardar</Notice>}
          </Panel>

          <Panel title={pending.length > 0 ? `Pendientes (${pending.length})` : 'Pendientes'} empty={pending.length === 0 && 'Todo al día ✓'}>
            {pending.map((p) => (
              <Row key={p.text} onClick={() => navigate(p.to)} title={p.text}
                value={<span className="text-[12px] text-indigo-600 dark:text-indigo-400">{p.action} →</span>} />
            ))}
          </Panel>

          <Panel title="Lo más vendido hoy" empty={topToday.length === 0 && 'Aparecerá con la primera venta'}>
            {topToday.map(([name, d]) => <Row key={name} title={name} detail={plural(d.qty, 'unidad', 'unidades')} value={fmt(d.revenue)} />)}
          </Panel>

          {lowStock.length > 0 && (
            <Panel title="Stock bajo" action={<LinkButton onClick={() => navigate('/inventario?filtro=bajo')}>Ver todos ({lowStock.length})</LinkButton>}>
              {lowStock.slice(0, 5).map((p) => (
                <Row key={p.id} title={p.name} value={<Badge variant={p.stock <= 2 ? 'danger' : 'low'}>{p.stock > 0 ? `quedan ${p.stock}` : 'agotado'}</Badge>} />
              ))}
            </Panel>
          )}
        </div>
      </div>
    </Page>
  )
}
