// Gráficos en SVG, sin librerías. Los colores viven en index.css (--chart-*).
// Todos muestran el detalle al pasar el mouse, tocar o moverse con las flechas.
import { useEffect, useRef, useState } from 'react'

const C = (n) => `var(--chart-${n})`
const INK = { fill: 'var(--chart-ink)', fontSize: 11 }

function useWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const obs = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)))
    obs.observe(ref.current)
    return () => obs.disconnect()
  }, [])
  return [ref, width]
}

// Marcas redondas del eje (0, 50 mil, 100 mil...)
export function niceTicks(min, max, count = 4) {
  const span = max - min || 1
  const raw  = span / count
  const pow  = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw))
  const ticks = []
  for (let t = Math.floor(min / step) * step; t < max + step; t += step) ticks.push(t)
  return ticks
}

function Tooltip({ x, width, title, rows }) {
  // Se pega al lado contrario para no salirse del gráfico
  const right = x > width / 2
  return (
    <div className="absolute top-1 z-10 pointer-events-none rounded-lg px-3 py-2 min-w-[130px] max-w-[240px]
      bg-gray-900 dark:bg-[#26262f] text-white shadow-lg border border-white/10"
      style={right ? { right: width - x + 12 } : { left: x + 12 }}>
      <p className="text-[11px] text-white/70 mb-1">{title}</p>
      {rows.map((r) => (
        <p key={r.name} className="flex items-center gap-2 text-[12px] whitespace-nowrap">
          {r.color && <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: r.color }} />}
          <span className="text-white/70">{r.name}</span>
          <b className="ml-auto pl-3 font-semibold tabular-nums">{r.value}</b>
        </p>
      ))}
    </div>
  )
}

export function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 mb-3">
      {items.map((i) => (
        <span key={i.name} className="flex items-center gap-1.5 text-[12px] text-gray-600 dark:text-white/60">
          <span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: i.color }} />{i.name}
        </span>
      ))}
    </div>
  )
}

// Base común: ancho medido, eje, grilla, punto activo y datos en tabla
function Plot({ points, series, format, formatAxis, height, label, min = 0, children }) {
  const [ref, width]      = useWidth()
  const [active, setActive] = useState(null)
  const values = points.flatMap((p) => p.values).filter((v) => v !== null && v !== undefined)
  const ticks  = niceTicks(Math.min(0, min, ...values), Math.max(1, ...values))
  const lo = ticks[0], hi = ticks[ticks.length - 1]
  const left = 58, top = 8, bottom = 24
  const plotW = Math.max(1, width - left - 8), plotH = height - top - bottom
  const band  = plotW / Math.max(1, points.length)
  const x = (i) => left + band * (i + 0.5)
  const y = (v) => top + plotH * (1 - (v - lo) / (hi - lo))

  // Solo las etiquetas que caben, contadas desde la última
  const widest = Math.max(1, ...points.map((p) => p.label.length)) * 6.5 + 10
  const every  = Math.max(1, Math.ceil(widest / band))
  const shown  = active !== null ? points[active] : null

  const pick = (e) => {
    const px = e.clientX - ref.current.getBoundingClientRect().left
    setActive(Math.min(points.length - 1, Math.max(0, Math.floor((px - left) / band))))
  }
  const onKey = (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!move) return
    e.preventDefault()
    setActive((a) => Math.min(points.length - 1, Math.max(0, (a ?? (move > 0 ? -1 : points.length)) + move)))
  }

  return (
    <>
      {series.length > 1 && <Legend items={series} />}
      <div ref={ref} className="relative w-full rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
        style={{ height }} tabIndex={0} role="group" aria-label={label}
        onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)}
        onKeyDown={onKey} onBlur={() => setActive(null)}>
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true" className="block">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={width - 8} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--chart-muted)' : 'var(--chart-grid)'} />
                <text x={left - 8} y={y(t) + 4} textAnchor="end" style={{ ...INK, fontVariantNumeric: 'tabular-nums' }}>{(formatAxis || format)(t)}</text>
              </g>
            ))}
            {points.map((p, i) => (points.length - 1 - i) % every === 0 && (
              <text key={i} x={x(i)} y={height - 6} textAnchor="middle" style={INK}>{p.label}</text>
            ))}
            {children({ x, y, band, active, zero: y(0) })}
          </svg>
        )}
        {shown && (
          <Tooltip x={x(active)} width={width} title={shown.title || shown.label}
            rows={series.map((s, i) => ({ ...s, value: shown.values[i] == null ? '—' : format(shown.values[i]) }))} />
        )}
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-[11px] text-gray-500 dark:text-white/45 w-fit">Ver los números</summary>
        <div className="max-h-56 overflow-auto mt-2">
          <table className="w-full text-[12px] text-gray-700 dark:text-white/70">
            <thead><tr><th className="text-left font-medium py-1">Fecha</th>{series.map((s) => <th key={s.name} className="text-right font-medium py-1 pl-3">{s.name}</th>)}</tr></thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={i} className="border-t border-black/[0.05] dark:border-white/[0.06]">
                  <td className="py-1">{p.title || p.label}</td>
                  {p.values.map((v, j) => <td key={j} className="text-right tabular-nums py-1 pl-3">{v == null ? '—' : format(v)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}

// Línea del período con el anterior en gris detrás.
// points: [{ label, title, values: [actual, anterior] }]; null = todavía no ocurre
export function TrendChart({ points, names, format, formatAxis, height = 260, label }) {
  const series = names.map((name, i) => ({ name, color: i === 0 ? C(1) : C('muted') }))
  return (
    <Plot points={points} series={series} format={format} formatAxis={formatAxis} height={height} label={label}>
      {({ x, y, active, zero }) => {
        const path = (i) => {
          let d = ''
          points.forEach((p, k) => {
            if (p.values[i] == null) return
            d += `${d ? 'L' : 'M'}${x(k).toFixed(1)},${y(p.values[i]).toFixed(1)}`
          })
          return d
        }
        const known = points.map((p, k) => (p.values[0] == null ? -1 : k)).filter((k) => k >= 0)
        const last  = known[known.length - 1]
        const dot   = active !== null && points[active].values[0] != null ? active : last
        return (
          <>
            {active !== null && <line x1={x(active)} x2={x(active)} y1={8} y2={height - 24} stroke="var(--chart-muted)" />}
            {names.length > 1 && <path d={path(1)} fill="none" stroke={C('muted')} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
            {known.length > 1 && <path d={`${path(0)}L${x(last)},${zero}L${x(known[0])},${zero}Z`} fill={C(1)} opacity="0.1" />}
            <path d={path(0)} fill="none" stroke={C(1)} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {dot !== undefined && <circle cx={x(dot)} cy={y(points[dot].values[0])} r="5" fill={C(1)} stroke="var(--chart-surface)" strokeWidth="2" />}
          </>
        )
      }}
    </Plot>
  )
}

// Columnas agrupadas. series: [{ name, color }], en el orden de `values`
export function ColumnChart({ points, series, format, formatAxis, height = 240, label }) {
  return (
    <Plot points={points} series={series} format={format} formatAxis={formatAxis} height={height} label={label}>
      {({ x, y, band, active, zero }) => {
        const w = Math.max(2, Math.min(24, (band * 0.72 - 2 * (series.length - 1)) / series.length))
        const total = w * series.length + 2 * (series.length - 1)
        return points.map((p, i) => (
          <g key={i} opacity={active === null || active === i ? 1 : 0.45}>
            {p.values.map((v, j) => {
              if (!v) return null
              const left = x(i) - total / 2 + j * (w + 2)
              const h = Math.abs(y(v) - zero), r = Math.min(4, w / 2, h)
              const up = v > 0 ? -1 : 1
              return <path key={j} fill={series[j].color}
                d={`M${left},${zero}v${up * (h - r)}q0,${up * r} ${r},${up * r}h${w - 2 * r}q${r},0 ${r},${-up * r}v${-up * (h - r)}z`} />
            })}
          </g>
        ))
      }}
    </Plot>
  )
}

// Barras horizontales para comparar. items: [{ key, label, value, detail }]
export function BarList({ items, format, onPick, color = C(1) }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <div className="flex flex-col gap-1">
      {items.map((i) => {
        const Tag = onPick ? 'button' : 'div'
        return (
          <Tag key={i.key} onClick={onPick && (() => onPick(i))}
            className={`w-[calc(100%+1rem)] text-left px-2 -mx-2 py-1.5 rounded-lg ${onPick ? 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]' : ''}`}>
            <div className="flex items-baseline justify-between gap-3 mb-1.5">
              <span className="text-[13px] text-gray-800 dark:text-white/85 truncate" title={i.label}>{i.label}</span>
              <span className="text-[13px] font-medium text-gray-900 dark:text-white tabular-nums shrink-0">{format(i.value)}</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex-1 h-2">
                <div className="h-full rounded-r" style={{ width: `${Math.max(0.5, (Math.max(0, i.value) / max) * 100)}%`, background: color }} />
              </div>
              {i.detail && <span className="text-[11px] text-gray-500 dark:text-white/50 shrink-0 flex items-center gap-1.5">{i.detail}</span>}
            </div>
          </Tag>
        )
      })}
    </div>
  )
}

// Cómo se reparte un total. items: [{ key, label, value }], máximo 4
export function ShareBar({ items, format }) {
  const total = items.reduce((a, i) => a + Math.max(0, i.value), 0) || 1
  return (
    <div>
      <div className="flex gap-0.5 h-3 mb-4" aria-hidden="true">
        {items.map((i, n) => i.value > 0 && (
          <div key={i.key} className="first:rounded-l last:rounded-r" title={`${i.label}: ${format(i.value)}`}
            style={{ width: `${(i.value / total) * 100}%`, background: i.color || C(n + 1) }} />
        ))}
      </div>
      {items.map((i, n) => (
        <div key={i.key} className="flex items-center gap-2 py-1.5 text-[13px]">
          <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ background: i.color || C(n + 1) }} />
          <span className="text-gray-700 dark:text-white/75">{i.label}</span>
          <span className="ml-auto font-medium text-gray-900 dark:text-white tabular-nums">{format(i.value)}</span>
          <span className="w-10 text-right text-[12px] text-gray-500 dark:text-white/50 tabular-nums">{Math.round((Math.max(0, i.value) / total) * 100)}%</span>
        </div>
      ))}
    </div>
  )
}

// Mapa de calor: más intenso = más venta. values[fila][columna]
export function Heatmap({ rows, cols, values, format, label }) {
  const [active, setActive] = useState(null)
  const max = Math.max(1, ...values.flat())
  const on  = active && values[active[0]]?.[active[1]] !== undefined ? active : null
  return (
    <div onPointerLeave={() => setActive(null)}>
      <p className="text-[12px] text-gray-600 dark:text-white/60 mb-3 min-h-[18px]" aria-live="polite">
        {on ? <>{rows[on[0]]} a las {cols[on[1]]}: <b className="text-gray-900 dark:text-white">{format(values[on[0]][on[1]])}</b> en promedio</> : 'Pasa por una casilla para ver el promedio.'}
      </p>
      <div className="overflow-x-auto">
        <div role="table" aria-label={label} className="grid gap-0.5" style={{ gridTemplateColumns: `76px repeat(${cols.length}, minmax(30px, 1fr))`, minWidth: 76 + cols.length * 32 }}>
          {rows.map((r, i) => (
            <div key={r} role="row" className="contents">
              <span role="rowheader" className="text-[12px] text-gray-600 dark:text-white/60 self-center">{r}</span>
              {cols.map((c, j) => (
                <div key={c} role="cell" tabIndex={0} aria-label={`${r} ${c}: ${format(values[i][j])}`}
                  onPointerEnter={() => setActive([i, j])} onPointerDown={() => setActive([i, j])} onFocus={() => setActive([i, j])}
                  className={`h-8 rounded-[4px] outline-none ${on && on[0] === i && on[1] === j ? 'ring-2 ring-gray-900 dark:ring-white' : ''}`}
                  style={{ background: values[i][j] > 0
                    ? `color-mix(in srgb, ${C(1)} ${Math.round(12 + 88 * (values[i][j] / max))}%, var(--chart-surface))`
                    : 'var(--chart-grid)', opacity: values[i][j] > 0 ? 1 : 0.5 }} />
              ))}
            </div>
          ))}
          <span />
          {cols.map((c) => <span key={c} className="text-[11px] text-center text-gray-500 dark:text-white/50 pt-1">{c.replace(':00', '')}</span>)}
        </div>
      </div>
    </div>
  )
}

export function Spark({ values }) {
  const pts = values.filter((v) => v !== null && v !== undefined)
  if (pts.length < 3) return null
  const max = Math.max(...pts), min = Math.min(0, ...pts), w = 72, h = 24
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * (w - 4) + 2).toFixed(1)},${(h - 3 - ((v - min) / (max - min || 1)) * (h - 6)).toFixed(1)}`).join('')
  return <svg width={w} height={h} aria-hidden="true" className="shrink-0 hidden sm:block"><path d={d} fill="none" stroke={C(1)} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" /></svg>
}
