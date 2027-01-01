// Piezas de las pantallas de análisis y gestión: encabezado, indicador, panel,
// pestañas y tabla ordenable. El punto de venta usa solo ui/index.jsx.
import { useState } from 'react'
import { Spark } from '../charts'
import { Stationery, StatIcon } from './stationery'

const MUTED = 'text-gray-500 dark:text-white/50'

export function Page({ title, subtitle, actions, children }) {
  return (
    <div className="flex flex-col gap-4 md:gap-5 w-full max-w-[1440px] mx-auto">
      {/* Tapa de cuaderno: perforaciones a la izquierda y útiles a la derecha */}
      <header className="relative overflow-hidden rounded-2xl text-white shadow-lg shadow-black/5 shrink-0" style={{ background: 'var(--sec-gradient)' }}>
        <div aria-hidden="true" className="absolute left-3 inset-y-0 w-2.5"
          style={{ backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.85) 4px, transparent 4.5px)', backgroundSize: '10px 20px', backgroundRepeat: 'no-repeat space' }} />
        {/* Los útiles ceden el espacio cuando hay muchos botones */}
        <div className="relative flex items-center flex-wrap gap-3 pl-9 pr-3 py-3.5 md:pl-10 md:pr-4 md:min-h-[92px]">
          <div className="min-w-0 max-w-xl">
            <h1 className="text-[26px] leading-tight font-bold tracking-tight">{title}</h1>
            {subtitle && <p className="text-[13px] mt-0.5 text-white/90">{subtitle}</p>}
          </div>
          <div className="hidden md:block flex-1 basis-0 min-w-0 self-center -my-3.5">
            <Stationery className="h-[92px]" />
          </div>
          {actions && <div className="flex items-center gap-2 flex-wrap max-w-full p-1.5 rounded-2xl bg-white dark:bg-[#121a2b] text-gray-900 dark:text-white">{actions}</div>}
        </div>
      </header>
      {children}
    </div>
  )
}

const SURFACE = `bg-white dark:bg-[#121a2b] border border-black/[0.07] dark:border-white/[0.08]
  rounded-2xl shadow-[0_2px_10px_rgba(40,50,80,0.05)] dark:shadow-none`

// `empty`: texto que reemplaza al contenido cuando no hay datos
export function Panel({ title, subtitle, action, empty, flush = false, className = '', children }) {
  return (
    <section className={`${SURFACE} min-w-0 ${flush ? 'overflow-hidden' : 'p-4 md:p-5'} ${className}`}>
      {(title || action) && (
        <div className={`flex items-start justify-between flex-wrap gap-x-3 gap-y-2 ${flush ? 'p-4 md:px-5' : 'mb-4'}`}>
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white"><span className="marker">{title}</span></h2>
            {subtitle && <p className={`text-[12px] mt-0.5 ${MUTED}`}>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {empty ? <p className={`text-[13px] text-center py-10 px-4 ${MUTED}`}>{empty}</p> : children}
    </section>
  )
}

// Variación en %. `invert`: subir es malo (por ejemplo, los gastos)
export function Delta({ value, invert = false }) {
  if (value === null || value === undefined) return null
  const flat = Math.abs(value) < 0.5
  const good = invert ? value < 0 : value > 0
  const tone = flat ? 'bg-black/[0.05] dark:bg-white/[0.08] text-gray-600 dark:text-white/60'
    : good ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
      : 'bg-red-500/10 text-red-600 dark:text-red-400'
  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap ${tone}`}>
      {flat ? '=' : value > 0 ? '▲' : '▼'}&nbsp;{Math.abs(value) >= 1000 ? '+999' : Math.abs(value).toFixed(0)}%
    </span>
  )
}

export function Kpi({ label, value, delta, invert, hint, spark, icon, onClick }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`${SURFACE} p-4 text-left min-w-0 flex flex-col ${onClick ? 'hover:border-indigo-500/40 transition-colors' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-medium text-gray-600 dark:text-white/70">{label}</p>
        {icon && <StatIcon name={icon} />}
      </div>
      <p className="font-display text-[21px] sm:text-[27px] leading-tight font-bold tracking-tight text-gray-900 dark:text-white mt-1 break-words">{value}</p>
      <div className="flex items-end justify-between gap-2 mt-auto pt-2 min-h-[28px]">
        <div className="flex items-center flex-wrap gap-x-1.5 gap-y-1 min-w-0">
          <Delta value={delta} invert={invert} />
          {hint && <span className={`text-[11px] ${MUTED}`}>{hint}</span>}
        </div>
        {spark && <Spark values={spark} />}
      </div>
    </Tag>
  )
}

export const KpiGrid = ({ children }) => <div className="kpis grid grid-cols-2 lg:grid-cols-4 gap-3">{children}</div>

export function Tabs({ options, value, onChange }) {
  return (
    <div role="tablist" className="flex gap-5 overflow-x-auto scrollbar-hidden border-b border-black/[0.08] dark:border-white/[0.08]">
      {options.map((o) => (
        <button key={o.key} role="tab" aria-selected={value === o.key} onClick={() => onChange(o.key)}
          className={`pb-2.5 -mb-px text-[14px] font-semibold whitespace-nowrap border-b-2 transition-colors ${
            value === o.key
              ? 'border-[color:var(--sec)] text-gray-900 dark:text-white'
              : `border-transparent ${MUTED} hover:text-gray-800 dark:hover:text-white/80`
          }`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

// Selector compacto para cambiar lo que muestra un panel
export function Segmented({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex p-0.5 rounded-lg bg-black/[0.05] dark:bg-white/[0.07]">
      {options.map((o) => (
        <button key={o.key} onClick={() => onChange(o.key)} aria-pressed={value === o.key}
          className={`px-2.5 py-1 rounded-md text-[12px] font-medium whitespace-nowrap transition-colors ${
            value === o.key ? 'bg-white dark:bg-white/[0.14] text-gray-900 dark:text-white shadow-sm' : MUTED
          }`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function LinkButton({ onClick, children, className = '' }) {
  return (
    <button onClick={onClick} className={`text-[12px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline ${className}`}>{children}</button>
  )
}

export function Row({ title, detail, value, valueDetail, onClick }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`w-full flex items-center justify-between gap-3 py-2.5 text-left border-b border-black/[0.05] dark:border-white/[0.06] last:border-none ${onClick ? 'hover:bg-black/[0.02] dark:hover:bg-white/[0.03]' : ''}`}>
      <div className="min-w-0">
        <p className="text-[13px] text-gray-800 dark:text-white/85 truncate" title={typeof title === 'string' ? title : undefined}>{title}</p>
        {detail && <p className={`text-[11px] mt-0.5 ${MUTED}`}>{detail}</p>}
      </div>
      <div className="text-right shrink-0">
        <div className="text-[13px] font-medium text-gray-900 dark:text-white tabular-nums">{value}</div>
        {valueDetail && <div className={`text-[11px] mt-0.5 ${MUTED}`}>{valueDetail}</div>}
      </div>
    </Tag>
  )
}

// Tabla que se ordena tocando el encabezado.
// columns: [{ key, label, num, wide, sort: (fila) => valor, render: (fila) => nodo }]
// Las `wide` se ocultan en el celular, para que lo principal se vea sin deslizar.
// onRow abre una fila; canOpen dice cuáles se pueden abrir (por defecto, todas)
export function DataTable({ columns, rows, rowKey = (r) => r.id, initialSort, onRow, canOpen = () => true, empty = 'Sin datos', pageSize = 25, minWidth = 640 }) {
  const [sort, setSort]   = useState(initialSort || null) // { key, desc }
  const [limit, setLimit] = useState(pageSize)

  const col = sort && columns.find((c) => c.key === sort.key)
  const sorted = col ? [...rows].sort((a, b) => {
    const x = col.sort(a), y = col.sort(b)
    if (x == null || y == null) return (x == null) - (y == null) // lo vacío, siempre al final
    const order = typeof x === 'string' ? x.localeCompare(y, 'es') : x - y
    return sort.desc ? -order : order
  }) : rows

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px] sm:min-w-[var(--table-min)]" style={{ '--table-min': `${minWidth}px` }}>
          <thead>
            <tr className="border-y border-black/[0.07] dark:border-white/[0.08] bg-black/[0.015] dark:bg-white/[0.02]">
              {columns.map((c) => {
                const on = sort?.key === c.key
                return (
                  <th key={c.key} aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : undefined}
                    className={`${c.wide ? 'hidden sm:table-cell' : ''} px-3 sm:px-4 py-2.5 text-[11px] font-medium whitespace-nowrap ${MUTED} ${c.num ? 'text-right' : 'text-left'}`}>
                    {c.sort ? (
                      <button onClick={() => setSort({ key: c.key, desc: on ? !sort.desc : Boolean(c.num) })}
                        className={`hover:text-gray-900 dark:hover:text-white ${on ? 'text-gray-900 dark:text-white' : ''}`}>
                        {c.label}{on ? (sort.desc ? ' ↓' : ' ↑') : ''}
                      </button>
                    ) : c.label}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && (
              <tr><td colSpan={columns.length} className={`text-center py-12 ${MUTED}`}>{empty}</td></tr>
            )}
            {sorted.slice(0, limit).map((r) => (
              <tr key={rowKey(r)} onClick={onRow && canOpen(r) ? () => onRow(r) : undefined}
                className={`border-b border-black/[0.05] dark:border-white/[0.06] last:border-none hover:bg-black/[0.02] dark:hover:bg-white/[0.03] ${onRow && canOpen(r) ? 'cursor-pointer' : ''}`}>
                {columns.map((c) => (
                  <td key={c.key} className={`${c.wide ? 'hidden sm:table-cell' : ''} px-3 sm:px-4 py-2.5 text-gray-700 dark:text-white/75 ${c.num ? 'text-right tabular-nums whitespace-nowrap' : ''}`}>{c.render(r)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > limit && (
        <div className="p-3 text-center border-t border-black/[0.05] dark:border-white/[0.06]">
          <LinkButton onClick={() => setLimit(limit + pageSize * 2)}>Ver más (quedan {sorted.length - limit})</LinkButton>
        </div>
      )}
    </>
  )
}
