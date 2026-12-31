import { useEffect } from 'react'

export const inputCls = `h-9 rounded-lg px-3 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
  border border-black/[0.08] dark:border-white/[0.08] text-gray-900 dark:text-white
  placeholder:text-gray-400 dark:placeholder:text-white/25
  focus:outline-none focus:ring-2 focus:ring-indigo-500/30`

export const GRADIENT = { background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }

// Ventana sobre la pantalla. Esc y el clic afuera la cierran, salvo que
// `locked` lo impida (por ejemplo con datos escritos o guardando).
export function Modal({ title, subtitle, onClose, locked = false, size = 'max-w-md', children }) {
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape' && !locked) onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose, locked])

  return (
    <div role="dialog" aria-label={title}
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto"
      style={{ background: 'rgba(0,0,0,0.7)' }}
      onMouseDown={(e) => { if (e.target === e.currentTarget && !locked) onClose() }}>
      <div className={`w-full ${size} my-auto bg-white dark:bg-[#141420] rounded-2xl border border-black/[0.08] dark:border-white/[0.1] p-4 sm:p-6`}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">{title}</h2>
            {subtitle && <p className="text-[12px] text-gray-400 dark:text-white/30 mt-0.5">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Cerrar"
            className="shrink-0 text-lg leading-none text-gray-400 hover:text-gray-600 dark:hover:text-white/70">×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

// Aviso de una línea: 'error' | 'warn' | 'ok'
export function Notice({ variant = 'warn', children, className = '' }) {
  const styles = {
    error: 'bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400',
    warn:  'bg-amber-500/[0.08] border-amber-500/20 text-amber-600 dark:text-amber-400',
    ok:    'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400',
  }
  return (
    <div role={variant === 'error' ? 'alert' : 'status'}
      className={`px-3 py-2.5 rounded-xl border text-[12px] ${styles[variant]} ${className}`}>
      {children}
    </div>
  )
}

export function Spinner({ className = 'py-12' }) {
  return (
    <div className={`flex items-center justify-center ${className}`}>
      <div className="w-5 h-5 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
    </div>
  )
}

export function Stat({ label, value, hint, gradient }) {
  return (
    <div className="rounded-2xl p-4" style={{ background: gradient }}>
      <p className="text-[10px] uppercase tracking-widest text-white/50 mb-2">{label}</p>
      <p className="text-[20px] font-semibold text-white tracking-tight tabular-nums">{value}</p>
      {hint && <p className="text-[10px] text-white/60 mt-1">{hint}</p>}
    </div>
  )
}

export function Field({ label, children, className = '' }) {
  return (
    <label className={`flex flex-col gap-1 ${className}`}>
      <span className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">{label}</span>
      {children}
    </label>
  )
}

// Grupo de botones para elegir una opción
export function Chips({ options, value, onChange, disabled = false }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.key} type="button" disabled={disabled} onClick={() => onChange(o.key)} aria-pressed={value === o.key}
          className={`px-3 py-1.5 rounded-xl text-[12px] font-medium transition-all border ${
            value === o.key
              ? 'text-white border-transparent'
              : 'bg-black/[0.04] dark:bg-white/[0.04] text-gray-600 dark:text-white/50 border-black/[0.08] dark:border-white/[0.08] hover:bg-black/[0.07]'
          }`}
          style={value === o.key ? GRADIENT : {}}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

// MetricCard
export function MetricCard({ label, value, delta, deltaPositive, gradient, icon }) {
  return (
    <div className="rounded-2xl p-4 relative overflow-hidden" style={{ background: gradient }}>
      <p className="text-[10px] uppercase tracking-widest mb-2 text-white/50">{label}</p>
      <p className="text-[22px] font-semibold tracking-tight text-white">{value}</p>
      {delta && (
        <p className="text-[11px] mt-1 text-white/50">
          <b className={deltaPositive ? 'text-emerald-300' : 'text-red-300'}>{delta}</b>
          {' '}vs ayer
        </p>
      )}
      {icon && (
        <div className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[10px]
          bg-white/10 flex items-center justify-center">
          {icon}
        </div>
      )}
    </div>
  )
}

// Badge
export function Badge({ children, variant = 'default' }) {
  const styles = {
    default: 'bg-black/5 dark:bg-white/[0.06] text-gray-500 dark:text-white/30 border border-black/[0.08] dark:border-white/[0.08]',
    low:     'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    ok:      'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    danger:  'bg-red-500/10 text-red-600 dark:text-red-400',
  }
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full ${styles[variant]}`}>
      {(variant === 'low' || variant === 'ok' || variant === 'danger') && (
        <span className="w-1.5 h-1.5 rounded-full bg-current" />
      )}
      {children}
    </span>
  )
}

// Button
export function Button({ children, onClick, variant = 'primary', className = '', disabled = false }) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-[12px] font-medium transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
  const variants = {
    primary:   'text-white border-none',
    secondary: 'bg-black/5 dark:bg-white/[0.06] text-gray-700 dark:text-white/70 border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/10 dark:hover:bg-white/[0.1]',
    danger:    'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 hover:bg-red-500/15',
  }
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${base} ${variants[variant]} ${className}`}
      style={variant === 'primary' ? { background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' } : {}}
    >
      {children}
    </button>
  )
}

// Card
export function Card({ children, className = '' }) {
  return (
    <div className={`bg-white dark:bg-white/[0.04] border border-black/[0.07] dark:border-white/[0.07] rounded-2xl p-4 ${className}`}>
      {children}
    </div>
  )
}

// CardHeader
export function CardHeader({ title, badge }) {
  return (
    <div className="flex items-center justify-between mb-4">
      <h3 className="text-[13px] font-medium text-gray-900 dark:text-white/80">{title}</h3>
      {badge && <Badge>{badge}</Badge>}
    </div>
  )
}

// Input
export function Input({ label, error, ...props }) {
  return (
    <div className="flex flex-col gap-1">
      {label && <label className="text-[11px] text-gray-500 dark:text-white/40 uppercase tracking-wide">{label}</label>}
      <input
        {...props}
        className={`h-9 rounded-lg px-3 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
          text-gray-900 dark:text-white
          placeholder:text-gray-400 dark:placeholder:text-white/25
          focus:outline-none focus:ring-2 transition-all
          ${error
            ? 'border border-red-400 dark:border-red-500/70 focus:ring-red-400/30'
            : 'border border-black/[0.08] dark:border-white/[0.08] focus:ring-brand-500/30'
          }`}
      />
      {error && <p className="text-[11px] text-red-500 dark:text-red-400 mt-0.5">{error}</p>}
    </div>
  )
}
