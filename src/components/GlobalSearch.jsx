import { useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { isLowStock } from '../firebase/products'
import { Notice, Spinner } from './ui'
import { fmt, fmtDate, plural } from '../lib/format'
import { PURCHASE_STATUS } from '../lib/purchaseStatus'

function Section({ title, items, letter, color, onSelect, render }) {
  if (items.length === 0) return null
  return (
    <div className="mb-2">
      <p className="text-[10px] uppercase tracking-widest text-gray-400 dark:text-white/25 px-4 py-2">{title} ({items.length})</p>
      {items.map((item) => {
        const { name, detail, amount } = render(item)
        return (
          <button key={item.id} onClick={() => onSelect(item)}
            className="flex items-center justify-between gap-3 px-4 py-2.5 w-full text-left
              hover:bg-black/[0.03] dark:hover:bg-white/[0.04] focus:bg-black/[0.03] dark:focus:bg-white/[0.04] focus:outline-none">
            <span className="flex items-center gap-3 min-w-0">
              <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-[10px] font-semibold ${color}`}>{letter}</span>
              <span className="min-w-0">
                <span className="block text-[13px] text-gray-900 dark:text-white truncate">{name}</span>
                <span className="block text-[11px] text-gray-400 dark:text-white/30 truncate">{detail}</span>
              </span>
            </span>
            {amount !== undefined && <span className="text-[12px] font-medium text-gray-700 dark:text-white/60 tabular-nums shrink-0">{fmt(amount)}</span>}
          </button>
        )
      })}
    </div>
  )
}

export default function GlobalSearch({ isOpen, close, term, setTerm, results, loading, error, totalResults }) {
  const inputRef    = useRef(null)
  const navigate    = useNavigate()
  const { isAdmin } = useAuth()

  useEffect(() => {
    if (isOpen) setTimeout(() => inputRef.current?.focus(), 50)
  }, [isOpen])

  const go = (path) => { navigate(path); close() }

  if (!isOpen) return null

  const openProduct = (p) => go(`/inventario?producto=${p.id}`)
  const message = 'px-4 py-8 text-center text-sm text-gray-400 dark:text-white/30'

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[10vh] px-4"
      style={{ background: 'rgba(0,0,0,0.6)' }}
      onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="w-full max-w-lg bg-white dark:bg-[#141420] border border-black/[0.08] dark:border-white/[0.1] rounded-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-black/[0.07] dark:border-white/[0.07]">
          <input ref={inputRef} type="text" value={term} onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              // Enter abre el producto solo si no hay dudas de cuál es
              if (e.key !== 'Enter') return
              const exact = results.products.find((p) => p.barcode && p.barcode === term.trim())
              if (exact || results.products.length === 1) openProduct(exact || results.products[0])
            }}
            placeholder={isAdmin ? 'Buscar productos, ventas, compras o proveedores...' : 'Buscar productos o ventas...'}
            className="flex-1 min-w-0 bg-transparent text-sm text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25 focus:outline-none" />
          {term && <button onClick={() => setTerm('')} className="text-[11px] text-gray-400 dark:text-white/30">Limpiar</button>}
          <button onClick={close} aria-label="Cerrar búsqueda"
            className="px-2 py-1 rounded text-[10px] font-medium bg-black/[0.05] dark:bg-white/[0.07] text-gray-400 dark:text-white/25">Esc</button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto py-2">
          {error && <Notice variant="error" className="mx-4">No se pudo buscar. Revisa la conexión y vuelve a abrir el buscador.</Notice>}
          {loading && <Spinner />}
          {!loading && !error && !term.trim() && <p className={message}>Escribe parte del nombre o escanea un código. No importan las tildes.</p>}
          {!loading && !error && term.trim() && totalResults === 0 && <p className={message}>Sin resultados para "{term}"</p>}

          <Section title="Productos" items={results.products} letter="P" color="bg-indigo-500/10 text-indigo-500 dark:text-indigo-400"
            onSelect={openProduct}
            render={(p) => ({ name: p.name, detail: `${p.category || 'Sin categoría'} · Stock: ${p.stock}${isLowStock(p) ? ' (bajo)' : ''}`, amount: p.price || 0 })} />
          <Section title="Proveedores" items={results.suppliers} letter="S" color="bg-sky-500/10 text-sky-600 dark:text-sky-400"
            onSelect={(s) => go(`/proveedores?id=${encodeURIComponent(s.id)}`)}
            render={(s) => ({ name: s.name, detail: [s.contact, s.phone].filter(Boolean).join(' · ') || s.category || '—' })} />
          <Section title="Ventas recientes" items={results.sales} letter="V" color="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            onSelect={(s) => go(`/tesoreria?venta=${s.id}`)}
            render={(s) => ({ name: s.items?.map((i) => i.name).join(', ') || 'Venta', detail: `#${String(s.receipt || s.id).slice(-6)} · ${fmtDate(s.createdAt)}`, amount: s.total })} />
          <Section title="Compras" items={results.purchases} letter="C" color="bg-amber-500/10 text-amber-600 dark:text-amber-400"
            onSelect={(p) => go(`/compras?orden=${p.id}`)}
            render={(p) => ({ name: p.supplier, detail: `${plural(p.items?.length || 0, 'producto')} · ${fmtDate(p.createdAt)} · ${PURCHASE_STATUS[p.status]?.label || p.status}`, amount: p.total || 0 })} />
        </div>
      </div>
    </div>
  )
}
