// Dibujos de librería: los útiles de los encabezados y los íconos de las tarjetas

// Cada útil es un dibujo aparte: si falta espacio, los que no caben pasan a la
// fila de abajo, que queda oculta, y ninguno se ve cortado
const TOOLS = [
  // Cuaderno
  { key: 'cuaderno', box: '20 5 100 110', art: (
    <g transform="rotate(-9 70 60)">
      <rect x="40" y="18" width="62" height="82" rx="6" fill="#fff" />
      <rect x="40" y="18" width="14" height="82" rx="6" fill="#ffd25e" />
      <path d="M62 38h32M62 50h32M62 62h32M62 74h20" stroke="#b9d3f2" strokeWidth="3" strokeLinecap="round" />
      {[28, 42, 56, 70, 84].map((y) => <path key={y} d={`M35 ${y}h10`} stroke="#22304a" strokeWidth="3" strokeLinecap="round" />)}
    </g>
  ) },
  // Regla
  { key: 'regla', box: '110 0 75 110', art: (
    <g transform="rotate(14 150 60)">
      <rect x="128" y="4" width="24" height="104" rx="4" fill="#7fe0d2" />
      {[14, 24, 34, 44, 54, 64, 74, 84, 94].map((y, i) => <path key={y} d={`M128 ${y}h${i % 2 ? 7 : 12}`} stroke="#0b6b60" strokeWidth="2" />)}
    </g>
  ) },
  // Lápiz
  { key: 'lapiz', box: '165 0 90 110', art: (
    <g transform="rotate(38 205 55)">
      <rect x="196" y="-8" width="18" height="12" rx="4" fill="#ff8fa3" />
      <rect x="196" y="3" width="18" height="8" fill="#d5dbe6" />
      <rect x="196" y="11" width="6" height="68" fill="#ffb21f" />
      <rect x="202" y="11" width="6" height="68" fill="#ffc94d" />
      <rect x="208" y="11" width="6" height="68" fill="#f59a00" />
      <path d="M196 79h18l-9 22z" fill="#ffe3bd" />
      <path d="M202 93.500h6l-3 7.500z" fill="#22304a" />
    </g>
  ) },
]

export function Stationery({ className = '' }) {
  return (
    <div aria-hidden="true" className={`flex flex-row-reverse flex-wrap overflow-hidden ${className}`}>
      {[...TOOLS].reverse().map((t) => <svg key={t.key} viewBox={t.box} className="h-full w-auto shrink-0" fill="none">{t.art}</svg>)}
    </div>
  )
}

const PATHS = {
  money:    'M2 4.500h12v7H2zM8 6.300a1.700 1.700 0 100 3.400 1.700 1.700 0 000-3.400M4.300 8h.01M11.700 8h.01',
  profit:   'M2 11.500l4-4 2.500 2.500L14 4.500M10.500 4.500H14V8',
  receipt:  'M3.500 2v12l1.500-1 1.500 1L8 13l1.500 1 1.500-1 1.500 1V2zM6 5.500h4M6 8.500h4',
  ticket:   'M2.500 7.500v-5h5l6 6-5 5zM5.300 5.300h.01',
  wallet:   'M2.500 4.500h11v8h-11zM2.500 4.500l8-2v2M10.500 8.500h3',
  box:      'M8 2l5.500 2.800v6.400L8 14l-5.500-2.800V4.800zM2.500 4.800L8 7.600l5.500-2.800M8 7.600V14',
  truck:    'M1.500 4h8v7h-8zM9.500 6.500h3l2 2.300V11h-5M4.500 13a1.300 1.300 0 100-2.600 1.300 1.300 0 000 2.600M11.500 13a1.300 1.300 0 100-2.600 1.300 1.300 0 000 2.600',
  calendar: 'M2.500 3.500h11v10h-11zM2.500 6.500h11M5.500 2v3M10.500 2v3',
  clock:    'M8 2a6 6 0 100 12A6 6 0 008 2M8 5v3.200l2.200 1.300',
  star:     'M8 2l1.800 3.800 4.200.5-3.100 2.900.8 4.100L8 11.300l-3.700 2 .8-4.100L2 6.300l4.200-.5z',
  pause:    'M8 2a6 6 0 100 12A6 6 0 008 2M6.500 6v4M9.500 6v4',
  in:       'M8 2.500v8M4.800 7.500L8 10.700l3.200-3.200M3 13.500h10',
  out:      'M8 10.700v-8M4.800 5.800L8 2.600l3.200 3.200M3 13.500h10',
  people:   'M6 7.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5M1.500 13.500c0-2.500 2-4 4.500-4s4.500 1.500 4.500 4M11 3a2.300 2.300 0 010 4.300M12.300 9.800c1.400.6 2.200 1.900 2.200 3.700',
}

export function StatIcon({ name }) {
  return (
    <span className="kpi-icon w-8 h-8 rounded-[10px] shrink-0 flex items-center justify-center text-white">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
    </span>
  )
}
