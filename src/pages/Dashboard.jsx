import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getSalesByRange, subscribeSalesToday } from '../firebase/sales'
import { getProducts, isLowStock } from '../firebase/products'
import { getCashflowToday, getTodayCashOpen } from '../firebase/cashflow'
import { getPurchases } from '../firebase/purchases'
import { getSettings, saveSettings } from '../firebase/settings'
import { useAuth } from '../context/AuthContext'
import { Card, CardHeader, Badge, Button, Notice, Spinner } from '../components/ui'
import { fmt, fmtTime, plural } from '../lib/format'
import { paymentLabel, balanceByMethod } from '../lib/payments'
import { isOpenPurchase } from '../lib/purchaseStatus'

const fmtShort = (n) => {
  if (Math.abs(n) >= 1000000) return `$${(n / 1000000).toFixed(1)}M`
  if (Math.abs(n) >= 1000)    return `$${Math.round(n / 1000)}K`
  return fmt(n)
}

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

function Delta({ value, suffix = '' }) {
  if (value === null || value === undefined) return null
  const positive = value >= 0
  return (
    <span className={`text-[11px] font-medium ${positive ? 'text-emerald-500 dark:text-emerald-400' : 'text-red-400'}`}>
      {positive ? '↑' : '↓'} {Math.abs(value).toFixed(1)}{suffix}
    </span>
  )
}

function WeeklyChart({ thisWeek, lastWeek }) {
  const maxVal = Math.max(...thisWeek.map((d) => d.total), ...lastWeek.map((d) => d.total), 1)

  return (
    <div className="flex flex-col gap-3">
      {/* Legend */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm" style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }} />
          <span className="text-[11px] text-gray-500 dark:text-white/40">Esta semana</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm bg-gray-200 dark:bg-white/[0.12]" />
          <span className="text-[11px] text-gray-500 dark:text-white/40">Semana anterior</span>
        </div>
      </div>

      {/* Bars */}
      <div className="flex items-end gap-1.5 h-36">
        {thisWeek.map((day, i) => {
          const thisH  = Math.max(4, Math.round((day.total / maxVal) * 128))
          const lastH  = Math.max(4, Math.round(((lastWeek[i]?.total || 0) / maxVal) * 128))
          const isToday = i === thisWeek.length - 1
          return (
            <div key={day.label} className="flex-1 flex flex-col items-center gap-1">
              <div className="w-full flex items-end gap-0.5" style={{ height: '132px' }}>
                {/* Last week bar */}
                <div className="flex-1 rounded-t-md bg-gray-200 dark:bg-white/[0.1] transition-all"
                  style={{ height: `${lastH}px` }}
                  title={`Sem. ant.: ${fmt(lastWeek[i]?.total || 0)}`}
                />
                {/* This week bar */}
                <div className="flex-1 rounded-t-md transition-all"
                  style={{
                    height: `${thisH}px`,
                    background: isToday
                      ? 'linear-gradient(180deg,#a78bfa,#6366f1)'
                      : 'linear-gradient(180deg,#8b5cf6,#6366f1)',
                    opacity: isToday ? 1 : 0.75,
                  }}
                  title={`${day.label}: ${fmt(day.total)}`}
                />
              </div>
              <span className={`text-[10px] ${isToday ? 'text-indigo-500 dark:text-indigo-400 font-medium' : 'text-gray-400 dark:text-white/25'}`}>
                {day.label}
              </span>
            </div>
          )
        })}
      </div>

      {/* Day totals */}
      <div className="flex gap-1.5">
        {thisWeek.map((day, i) => {
          const last    = lastWeek[i]?.total || 0
          const delta   = last > 0 ? ((day.total - last) / last) * 100 : null
          const isToday = i === thisWeek.length - 1
          return (
            <div key={day.label} className="flex-1 text-center">
              {day.total > 0 && (
                <p className={`text-[9px] tabular-nums ${isToday ? 'text-indigo-500 dark:text-indigo-400 font-medium' : 'text-gray-400 dark:text-white/30'}`}>
                  {fmtShort(day.total)}
                </p>
              )}
              {delta !== null && day.total > 0 && (
                <p className={`text-[9px] ${delta >= 0 ? 'text-emerald-500' : 'text-red-400'}`}>
                  {delta >= 0 ? '+' : ''}{delta.toFixed(0)}%
                </p>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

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
  const weekDelta     = totalLastWeek > 0 ? ((totalThisWeek - totalLastWeek) / totalLastWeek) * 100 : null
  // Hoy se compara con el mismo día de la semana pasada HASTA esta hora
  const weekAgo       = new Date(Date.now() - WEEK_MS)
  const sameTime      = sumTotal(data.sales.filter((s) => {
    const d = s.createdAt?.toDate?.()
    return d?.toDateString() === weekAgo.toDateString() && d <= weekAgo
  }))
  const todayDelta    = sameTime > 0 ? ((totalHoy - sameTime) / sameTime) * 100 : null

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

  const dateStr = new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="flex flex-col gap-4">

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">Dashboard</h1>
          <p className="text-xs text-gray-400 dark:text-white/30 mt-0.5 capitalize">{dateStr} · San Fernando</p>
        </div>
        <Button onClick={() => navigate('/pos')}>+ Nueva venta</Button>
      </div>

      {error && <Notice>No se pudo actualizar: los números pueden estar atrasados.</Notice>}

      {pending.length > 0 && (
        <Card>
          <CardHeader title="Pendientes" badge={String(pending.length)} />
          {pending.map((p) => (
            <button key={p.text} onClick={() => navigate(p.to)}
              className="w-full flex items-center justify-between gap-3 py-2 text-left text-[13px] border-b border-black/[0.05] dark:border-white/[0.05] last:border-none">
              <span className="text-gray-800 dark:text-white/80">{p.text}</span>
              <span className="text-[12px] font-medium text-indigo-500 dark:text-indigo-400 shrink-0">{p.action} →</span>
            </button>
          ))}
        </Card>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl p-4 relative overflow-hidden" style={{ background: 'linear-gradient(135deg,#1e1b4b,#312e81)' }}>
          <p className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Ventas hoy</p>
          <p className="text-[22px] font-semibold text-white tracking-tight tabular-nums">{fmt(totalHoy)}</p>
          <div className="mt-1">{todayDelta !== null ? <Delta value={todayDelta} suffix="% vs. hace una semana a esta hora" /> : <span className="text-[11px] text-white/30">Sin comparativa aún</span>}</div>
        </div>
        <div className="rounded-2xl p-4 relative overflow-hidden" style={{ background: 'linear-gradient(135deg,#064e3b,#065f46)' }}>
          <p className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Transacciones</p>
          <p className="text-[22px] font-semibold text-white tracking-tight">{salesToday.length}</p>
          <p className="text-[11px] text-white/40 mt-1">hoy</p>
        </div>
        <div className="rounded-2xl p-4 relative overflow-hidden" style={{ background: 'linear-gradient(135deg,#1c1917,#292524)' }}>
          <p className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Ticket promedio</p>
          <p className="text-[22px] font-semibold text-white tracking-tight tabular-nums">{fmt(avgTicket)}</p>
          <p className="text-[11px] text-white/40 mt-1">hoy</p>
        </div>
        <div className="rounded-2xl p-4 relative overflow-hidden" style={{ background: 'linear-gradient(135deg,#4c1d95,#5b21b6)' }}>
          <p className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Efectivo en caja</p>
          <p className="text-[22px] font-semibold text-white tracking-tight tabular-nums">{fmt(drawer)}</p>
          <p className="text-[11px] text-white/40 mt-1">más {fmt(digital)} en tarjeta y transferencia</p>
        </div>
      </div>

      {/* Meta de ventas diaria */}
      <Card>
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <h3 className="text-[13px] font-medium text-gray-900 dark:text-white/80">Meta del día</h3>
              {dailyGoal > 0 && (
                <span className={`text-[11px] font-medium ${totalHoy >= dailyGoal ? 'text-emerald-500' : 'text-gray-400 dark:text-white/30'}`}>
                  {totalHoy >= dailyGoal ? '✓ ¡Cumplida!' : `${Math.round((totalHoy/dailyGoal)*100)}%`}
                </span>
              )}
            </div>
            {dailyGoal > 0 ? (
              <div className="flex flex-col gap-1.5">
                <div className="w-full h-2.5 bg-black/[0.06] dark:bg-white/[0.08] rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, Math.round((totalHoy/dailyGoal)*100))}%`,
                      background: totalHoy >= dailyGoal
                        ? 'linear-gradient(90deg,#059669,#10b981)'
                        : 'linear-gradient(90deg,#6366f1,#8b5cf6)'
                    }} />
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-gray-500 dark:text-white/40 tabular-nums">{fmt(totalHoy)}</span>
                  <span className="text-gray-400 dark:text-white/25 tabular-nums">meta: {fmt(dailyGoal)}</span>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-gray-400 dark:text-white/30">Sin meta configurada</p>
            )}
          </div>
          {isAdmin && <div className="ml-4 shrink-0">
            {editingGoal ? (
              <div className="flex items-center gap-2">
                <input type="number" value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && saveGoal(goalInput)}
                  placeholder="Ej: 50000" autoFocus
                  className="h-8 w-28 rounded-lg px-2 text-[12px] text-center
                    bg-black/[0.04] dark:bg-white/[0.05]
                    border border-black/[0.08] dark:border-white/[0.08]
                    text-gray-900 dark:text-white
                    focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
                <button onClick={() => saveGoal(goalInput)}
                  className="h-8 px-3 rounded-lg text-[12px] font-medium text-white"
                  style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
                  OK
                </button>
                <button onClick={() => setEditingGoal(false)}
                  className="h-8 px-2 rounded-lg text-[12px] text-gray-400 dark:text-white/30">
                  ✕
                </button>
              </div>
            ) : (
              <button onClick={() => { setGoalInput(String(dailyGoal || '')); setEditingGoal(true) }}
                className="text-[11px] text-indigo-500 dark:text-indigo-400 hover:text-indigo-600 transition-colors">
                {dailyGoal > 0 ? 'Cambiar meta' : 'Poner meta'}
              </button>
            )}
            {goalError && <p className="text-[11px] text-red-500 mt-1">No se pudo guardar</p>}
          </div>}
        </div>
      </Card>

      {/* Weekly chart + summary */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">

        <Card>
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="text-[13px] font-medium text-gray-900 dark:text-white/80">Tendencia semanal</h3>
              <p className="text-[11px] text-gray-400 dark:text-white/30 mt-0.5">Últimos 7 días vs semana anterior</p>
            </div>
            <div className="text-right">
              <p className="text-[15px] font-semibold text-gray-900 dark:text-white tabular-nums">{fmt(totalThisWeek)}</p>
              <div className="mt-0.5">
                {weekDelta !== null
                  ? <Delta value={weekDelta} suffix="% vs sem. ant." />
                  : <span className="text-[11px] text-gray-300 dark:text-white/20">Sin datos anteriores</span>
                }
              </div>
            </div>
          </div>
          <WeeklyChart thisWeek={thisWeek} lastWeek={lastWeek} />
        </Card>

        {/* Week summary */}
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="Esta semana" badge="7 días" />
            <div className="flex flex-col gap-2">
              {[
                ['Total ventas',       fmt(totalThisWeek)],
                ['Sem. anterior',      fmt(totalLastWeek)],
                ['Diferencia',         weekDelta !== null ? `${weekDelta >= 0 ? '+' : ''}${weekDelta.toFixed(1)}%` : '—'],
                ['Mejor día',          (() => { const best = [...thisWeek].sort((a,b) => b.total - a.total)[0]; return best?.total > 0 ? `${best.label} · ${fmtShort(best.total)}` : '—' })()],
                ['Días con ventas',    thisWeek.filter((d) => d.total > 0).length + ' de 7'],
              ].map(([label, val]) => (
                <div key={label} className="flex items-center justify-between">
                  <span className="text-[11px] text-gray-400 dark:text-white/30">{label}</span>
                  <span className="text-[12px] font-medium text-gray-700 dark:text-white/70">{val}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* Low stock alert */}
          {lowStock.length > 0 && (
            <Card>
              <CardHeader
                title="Stock bajo"
                badge={`${lowStock.length} producto${lowStock.length !== 1 ? 's' : ''}`}
              />
              <div className="flex flex-col">
                {lowStock.slice(0, 4).map((p) => (
                  <div key={p.id} className="flex items-center justify-between py-1.5
                    border-b border-black/[0.05] dark:border-white/[0.05] last:border-none">
                    <span className="text-[12px] text-gray-800 dark:text-white/70 truncate mr-2">{p.name}</span>
                    <Badge variant={p.stock <= 2 ? 'danger' : 'low'}>
                      {p.stock <= 2 ? 'Crítico' : 'Bajo'}
                    </Badge>
                  </div>
                ))}
                {lowStock.length > 4 && (
                  <button onClick={() => navigate('/inventario?filtro=bajo')}
                    className="text-[11px] text-indigo-500 dark:text-indigo-400 mt-2 text-left hover:text-indigo-600 transition-colors">
                    Ver todos ({lowStock.length}) →
                  </button>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Recent sales */}
      <Card>
        <CardHeader title="Últimas ventas de hoy" badge={`${salesToday.length} transacciones`} />
        {salesToday.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-white/30 text-center py-6">
            Sin ventas registradas hoy
          </p>
        ) : (
          <div>
            {salesToday.slice(0, 6).map((sale) => (
              <div key={sale.id} className="flex items-center justify-between py-2
                border-b border-black/[0.05] dark:border-white/[0.05] last:border-none">
                <div>
                  <p className="text-[12px] text-gray-800 dark:text-white/75">
                    {sale.items?.map((i) => i.name).join(', ').slice(0, 52) || '—'}
                  </p>
                  <p className="text-[10px] text-gray-400 dark:text-white/25 mt-0.5">
                    {fmtTime(sale.createdAt)} · {paymentLabel(sale.paymentMethod)}
                  </p>
                </div>
                <span className="text-[13px] font-semibold text-gray-900 dark:text-white tabular-nums">
                  {fmt(sale.total)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
