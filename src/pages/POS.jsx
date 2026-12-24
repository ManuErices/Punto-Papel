import { useState, useRef, useEffect, useCallback } from 'react'
import { getProductByBarcode, getProducts } from '../firebase/products'
import { createSale, getSalesToday, getSalesByRange } from '../firebase/sales'
import { getSettings, saveSettings } from '../firebase/settings'
import { getAnilladoConfig, saveAnilladoConfig } from '../firebase/serviceConfig'
import { useAuth } from '../context/AuthContext'
import { Card, Button, Badge } from '../components/ui'
import Receipt from '../components/Receipt'
import ServicePricesModal from './ServicePricesModal'
import { fmt, fmtTime, plural } from '../lib/format'
import { matchesSearch } from '../lib/text'
import { PAYMENT_METHODS, paymentLabel, resolvePayment } from '../lib/payments'
import { readPos, writePos, refreshCart, getSalesCounts } from '../lib/posStorage'

// Precio por volumen: desde esta cantidad de hojas se aplica bulkPrice a TODAS las hojas
const BULK_MIN_QTY = 11 // "sobre 10 hojas"

// Servicios rápidos de fotocopia/impresión — precio por unidad. Los que tienen
// bulkPrice usan precio escalonado. Son los valores iniciales: los vigentes se
// editan en "Precios" y se aplican con withPrices.
const QUICK_SERVICES = [
  { id: 'fotocopia-bn',    name: 'Fotocopia B/N',      priceKey: 'fotocopia_bn',    defaultPrice: 200,  bulkPrice: 150, icon: '📄' },
  { id: 'fotocopia-color', name: 'Fotocopia Color',    priceKey: 'fotocopia_color', defaultPrice: 300,  bulkPrice: 200, icon: '🖨️' },
  { id: 'impresion-bn',    name: 'Impresión B/N',      priceKey: 'impresion_bn',    defaultPrice: 200,  bulkPrice: 150, icon: '🖤' },
  { id: 'impresion-color', name: 'Impresión Color',    priceKey: 'impresion_color', defaultPrice: 300,  bulkPrice: 200, icon: '🎨' },
  { id: 'anillado',        name: 'Anillado',           priceKey: 'anillado',        defaultPrice: 1500, icon: '📎' },
  { id: 'enmicado',        name: 'Enmicado',           priceKey: 'enmicado',        defaultPrice: 800,  icon: '✨' },
]

const withPrices = (saved = {}) => QUICK_SERVICES.map((s) => ({
  ...s,
  defaultPrice: saved[s.priceKey]?.price || s.defaultPrice,
  ...(s.bulkPrice ? { bulkPrice: saved[s.priceKey]?.bulk || s.bulkPrice } : {}),
}))

// Precio unitario según cantidad (escalonado si el servicio tiene bulkPrice)
const getServiceUnitPrice = (service, qty) =>
  service.bulkPrice && qty >= BULK_MIN_QTY ? service.bulkPrice : service.defaultPrice

// Una cantidad escrita a mano nunca pasa de 4 dígitos. Si llega algo más largo
// es la pistola disparando con el cursor en un campo de cantidad.
const MAX_QTY_DIGITS = 4

// Montos con los que es probable que paguen: el total redondeado hacia arriba
// a cada billete (ej: $3.200 → 4.000, 5.000, 10.000, 20.000)
function suggestedCash(total) {
  if (total <= 0) return []
  const montos = [1000, 5000, 10000, 20000].map((b) => Math.ceil(total / b) * b)
  return [...new Set(montos)].filter((m) => m > total).sort((a, b) => a - b)
}

// Cantidad editable del carrito. El borrador permite borrar el campo para
// escribir otro número sin que el ítem desaparezca del carrito.
function QtyInput({ qty, error, onChange, onDone, onScan }) {
  const [draft, setDraft] = useState(null)
  const startQty = useRef(qty)

  const handleChange = (e) => {
    const v = e.target.value.replace(/\D/g, '')
    // Se conserva lo tecleado tal cual (aunque el stock limite la cantidad):
    // si no, no se podría reconocer un código largo de la pistola
    setDraft(v)
    if (v.length <= MAX_QTY_DIGITS && Number(v) > 0) onChange(Number(v))
  }

  const handleKeyDown = (e) => {
    if (e.key !== 'Enter') return
    if (draft && draft.length > MAX_QTY_DIGITS) {
      // Fue la pistola: se devuelve la cantidad original y se procesa el código
      onChange(startQty.current)
      onScan(draft)
    }
    setDraft(null)
    onDone()
  }

  return (
    <input type="text" inputMode="numeric" aria-label="Cantidad"
      value={draft ?? String(qty)}
      onFocus={(e) => { startQty.current = qty; e.target.select() }}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onBlur={() => {
        if (draft && draft.length > MAX_QTY_DIGITS) onChange(startQty.current)
        setDraft(null)
      }}
      className={`w-11 h-7 rounded-lg text-[13px] font-medium text-center tabular-nums
        bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08]
        focus:outline-none focus:ring-1 focus:ring-indigo-500/30
        ${error ? 'text-red-500' : 'text-gray-900 dark:text-white'}`} />
  )
}

function Tooltip({ text }) {
  return (
    <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full
      bg-black/[0.06] dark:bg-white/[0.08] text-gray-400 dark:text-white/30
      text-[9px] font-medium cursor-help" title={text}>?</span>
  )
}

function KbdHint({ keys }) {
  return (
    <span className="flex items-center gap-1">
      {keys.map((k) => (
        <kbd key={k} className="px-1.5 py-0.5 rounded text-[9px] font-medium
          bg-black/[0.06] dark:bg-white/[0.08] text-gray-400 dark:text-white/30
          border border-black/[0.1] dark:border-white/[0.1]">{k}</kbd>
      ))}
    </span>
  )
}

// Modal para ingresar cantidad de servicio rápido
function QuickServiceModal({ service, onAdd, onClose }) {
  const [qty, setQty]   = useState('')
  const qtyNum  = Number(qty) || 0
  const price   = getServiceUnitPrice(service, qtyNum)
  const total   = qtyNum * price
  const isBulk  = !!service.bulkPrice && qtyNum >= BULK_MIN_QTY

  const handleAdd = () => {
    if (qtyNum <= 0) return
    if (qty.length > MAX_QTY_DIGITS) { setQty(''); return } // disparo de la pistola
    onAdd(service, qtyNum)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.7)' }}
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-xs bg-white dark:bg-[#141420] rounded-2xl
        border border-black/[0.08] dark:border-white/[0.1] p-6">
        <div className="flex items-center gap-3 mb-5">
          <span className="text-2xl">{service.icon}</span>
          <div>
            <h3 className="text-[14px] font-semibold text-gray-900 dark:text-white">{service.name}</h3>
            <p className="text-[12px] text-gray-400 dark:text-white/30">
              {service.bulkPrice
                ? `${fmt(service.defaultPrice)} c/u · ${fmt(service.bulkPrice)} desde ${BULK_MIN_QTY}`
                : `${fmt(price)} c/u`}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">Cantidad</label>
            <input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              autoFocus placeholder="Ej: 10"
              className="h-10 rounded-xl px-3 text-[15px] font-medium text-center
                bg-black/[0.04] dark:bg-white/[0.05]
                border border-black/[0.08] dark:border-white/[0.08]
                text-gray-900 dark:text-white
                focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
          </div>
          {total > 0 && (
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-indigo-500/10">
              <span className="text-[12px] text-indigo-600 dark:text-indigo-400">
                Total <span className="opacity-70">({qtyNum} × {fmt(price)}{isBulk ? ' · precio por volumen' : ''})</span>
              </span>
              <span className="text-[18px] font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">{fmt(total)}</span>
            </div>
          )}
          <div className="flex gap-2 mt-1">
            <button onClick={onClose}
              className="flex-1 h-9 rounded-xl text-[12px] font-medium
                bg-black/[0.04] dark:bg-white/[0.05] text-gray-600 dark:text-white/50
                border border-black/[0.08] dark:border-white/[0.08]">
              Cancelar
            </button>
            <button onClick={handleAdd}
              disabled={!qty || Number(qty) <= 0}
              className="flex-1 h-9 rounded-xl text-[12px] font-medium text-white disabled:opacity-40"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
              Agregar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// Modal de desglose para Anillado.
// Precio de venta = hojas × precio de impresión (B/N o color, con precio por volumen)
//                 + (anillo + micas) × margen configurado.
// El costo real (hojas a costo de papel + anillo + micas) se guarda aparte para reportes.
function AnilladoModal({ config, services, onAdd, onClose, onOpenConfig }) {
  const [booklets, setBooklets] = useState('1')
  const [pages, setPages] = useState('')
  const [pageSizeId, setPageSizeId] = useState(config.pageCosts[0]?.id || '')
  const [printType, setPrintType] = useState('bn') // 'bn' | 'color'
  const [ringId, setRingId] = useState(config.ringTypes[0]?.id || '')
  const [micaId, setMicaId] = useState(config.micaTypes[0]?.id || '')

  const pageSize = config.pageCosts.find((p) => p.id === pageSizeId)
  const ring = config.ringTypes.find((r) => r.id === ringId)
  const mica = config.micaTypes.find((m) => m.id === micaId)

  const qtyBooklets = Number(booklets) || 0
  const ringsNeeded  = qtyBooklets * 1 // 1 anillo por cuadernillo
  const micasNeeded  = qtyBooklets * 2 // 2 micas por cuadernillo (portada + contraportada)

  const totalSheets = (Number(pages) || 0) * qtyBooklets
  const printSvc    = services.find((q) => q.id === (printType === 'color' ? 'impresion-color' : 'impresion-bn'))
  const sheetPrice  = getServiceUnitPrice(printSvc, totalSheets) // mismo precio que impresión/fotocopia
  const pagesPrice  = totalSheets * sheetPrice
  const isBulk      = totalSheets >= BULK_MIN_QTY

  const pageCost       = totalSheets * (pageSize?.cost || 0) // costo real de papel (para reportes)
  const ringCost       = (ring?.cost || 0) * ringsNeeded
  const micaCost       = (mica?.cost || 0) * micasNeeded
  const materialsCost  = ringCost + micaCost
  const materialsPrice = Math.round(materialsCost * config.margin)
  const cost           = pageCost + materialsCost
  const salePrice      = pagesPrice + materialsPrice
  const canAdd    = qtyBooklets > 0 && Number(pages) > 0 && pageSize && ring

  const handleAdd = () => {
    if (!canAdd) return
    const parts = [`${pages} hojas ${pageSize.name} ${printType === 'color' ? 'color' : 'B/N'}`, ring.name]
    if (mica && mica.cost > 0) parts.push(mica.name)
    const label = qtyBooklets > 1
      ? `Anillado x${qtyBooklets} (${parts.join(', ')})`
      : `Anillado (${parts.join(', ')})`
    onAdd({ name: label, cost, price: salePrice })
    onClose()
  }

  const handleEnter = (e) => {
    if (e.key !== 'Enter') return
    // Disparo de la pistola sobre un campo de cantidad: no agregar
    if (booklets.length > MAX_QTY_DIGITS) { setBooklets('1'); return }
    if (pages.length > MAX_QTY_DIGITS) { setPages(''); return }
    handleAdd()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.7)' }}
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-sm bg-white dark:bg-[#141420] rounded-2xl
        border border-black/[0.08] dark:border-white/[0.1] p-6">
        <div className="flex items-start justify-between mb-5">
          <div className="flex items-center gap-3">
            <span className="text-2xl">📎</span>
            <div>
              <h3 className="text-[14px] font-semibold text-gray-900 dark:text-white">Anillado</h3>
              <p className="text-[12px] text-gray-400 dark:text-white/30">Desglose de costos</p>
            </div>
          </div>
          {onOpenConfig && (
            <button onClick={onOpenConfig}
              className="text-[11px] font-medium text-indigo-500 dark:text-indigo-400 hover:text-indigo-600 shrink-0">
              ⚙ Configurar
            </button>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">
              Cuadernillos <span className="normal-case text-gray-400 dark:text-white/25">(copias a anillar)</span>
            </label>
            <input type="number" min="1" value={booklets} onChange={(e) => setBooklets(e.target.value)}
              onKeyDown={handleEnter}
              autoFocus placeholder="Ej: 1"
              className="h-10 rounded-xl px-3 text-[15px] font-medium text-center
                bg-black/[0.04] dark:bg-white/[0.05]
                border border-black/[0.08] dark:border-white/[0.08]
                text-gray-900 dark:text-white
                focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">
                Hojas <span className="normal-case text-gray-400 dark:text-white/25">c/u</span>
              </label>
              <input type="number" min="1" value={pages} onChange={(e) => setPages(e.target.value)}
                onKeyDown={handleEnter}
                placeholder="Ej: 50"
                className="h-10 rounded-xl px-3 text-[15px] font-medium text-center
                  bg-black/[0.04] dark:bg-white/[0.05]
                  border border-black/[0.08] dark:border-white/[0.08]
                  text-gray-900 dark:text-white
                  focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">Tamaño</label>
              <select value={pageSizeId} onChange={(e) => setPageSizeId(e.target.value)}
                className="h-10 rounded-xl px-2 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
                  border border-black/[0.08] dark:border-white/[0.08]
                  text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30">
                {config.pageCosts.length === 0 && <option value="">Sin tamaños</option>}
                {config.pageCosts.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex gap-1.5">
            {[{ key: 'bn', label: 'Blanco y negro' }, { key: 'color', label: 'Color' }].map((t) => (
              <button key={t.key} type="button" onClick={() => setPrintType(t.key)}
                className={`flex-1 h-9 rounded-xl text-[12px] font-medium transition-all border ${
                  printType === t.key
                    ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30'
                    : 'bg-black/[0.04] dark:bg-white/[0.05] text-gray-500 dark:text-white/40 border-black/[0.08] dark:border-white/[0.08]'
                }`}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">Tipo de anillo</label>
            <select value={ringId} onChange={(e) => setRingId(e.target.value)}
              className="h-10 rounded-xl px-3 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
                border border-black/[0.08] dark:border-white/[0.08]
                text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30">
              {config.ringTypes.length === 0 && <option value="">Sin tipos configurados</option>}
              {config.ringTypes.map((r) => (
                <option key={r.id} value={r.id}>{r.name} — {fmt(r.cost)}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">Mica</label>
            <select value={micaId} onChange={(e) => setMicaId(e.target.value)}
              className="h-10 rounded-xl px-3 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
                border border-black/[0.08] dark:border-white/[0.08]
                text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30">
              {config.micaTypes.length === 0 && <option value="">Sin tipos configurados</option>}
              {config.micaTypes.map((m) => (
                <option key={m.id} value={m.id}>{m.name} — {fmt(m.cost)}</option>
              ))}
            </select>
          </div>

          {salePrice > 0 && (
            <div className="flex flex-col gap-1 px-3 py-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
              {totalSheets > 0 && (
                <div className="flex justify-between text-[11px] text-gray-500 dark:text-white/40">
                  <span>
                    {totalSheets} hoja{totalSheets !== 1 ? 's' : ''} {printType === 'color' ? 'color' : 'B/N'} × {fmt(sheetPrice)}
                    {isBulk ? ' · por volumen' : ''}
                  </span>
                  <span className="tabular-nums">{fmt(pagesPrice)}</span>
                </div>
              )}
              <div className="flex justify-between text-[11px] text-gray-500 dark:text-white/40">
                <span>
                  {ringsNeeded} anillo{ringsNeeded !== 1 ? 's' : ''} · {micasNeeded} mica{micasNeeded !== 1 ? 's' : ''}
                  {' '}({fmt(materialsCost)} × {Math.round(config.margin * 100)}%)
                </span>
                <span className="tabular-nums">{fmt(materialsPrice)}</span>
              </div>
              <div className="flex justify-between items-center pt-1 mt-1 border-t border-black/[0.06] dark:border-white/[0.06]">
                <span className="text-[12px] text-indigo-600 dark:text-indigo-400">
                  Precio de venta
                </span>
                <span className="text-[18px] font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {fmt(salePrice)}
                </span>
              </div>
            </div>
          )}

          <div className="flex gap-2 mt-1">
            <button onClick={onClose}
              className="flex-1 h-9 rounded-xl text-[12px] font-medium
                bg-black/[0.04] dark:bg-white/[0.05] text-gray-600 dark:text-white/50
                border border-black/[0.08] dark:border-white/[0.08]">
              Cancelar
            </button>
            <button onClick={handleAdd} disabled={!canAdd}
              className="flex-1 h-9 rounded-xl text-[12px] font-medium text-white disabled:opacity-40"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
              Agregar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// Modal de configuración: define el costo por hoja, el margen, y los tipos
// de anillo/mica disponibles (con su costo cada uno). Se guarda en Firestore
// para que quede disponible en cualquier dispositivo.
function AnilladoConfigModal({ config, onSave, onClose }) {
  const [local, setLocal]   = useState(config)
  const [saving, setSaving] = useState(false)

  const updateList = (key, id, field, value) =>
    setLocal((prev) => ({
      ...prev,
      [key]: prev[key].map((item) =>
        item.id === id ? { ...item, [field]: field === 'cost' ? (Number(value) || 0) : value } : item
      ),
    }))

  const addItem = (key, prefix) =>
    setLocal((prev) => ({
      ...prev,
      [key]: [...prev[key], { id: `${prefix}-${Date.now()}`, name: '', cost: 0 }],
    }))

  const removeItem = (key, id) =>
    setLocal((prev) => ({ ...prev, [key]: prev[key].filter((i) => i.id !== id) }))

  const handleSave = async () => {
    setSaving(true)
    try { await onSave(local) } finally { setSaving(false) }
  }

  const inputCls = 'h-8 rounded-lg px-2 text-[12px] bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25 focus:outline-none focus:ring-1 focus:ring-indigo-500/30'

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 overflow-y-auto"
      style={{ background: 'rgba(0,0,0,0.75)' }}>
      <div className="w-full max-w-lg bg-white dark:bg-[#141420] rounded-2xl
        border border-black/[0.08] dark:border-white/[0.1] p-6 my-4">
        <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white mb-1">Configurar Anillado</h3>
        <p className="text-[12px] text-gray-400 dark:text-white/30 mb-5">
          Costos usados para calcular el precio de venta automáticamente
        </p>

        <div className="flex flex-col gap-1 mb-5 max-w-[200px]">
          <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">Margen (%)</label>
          <input type="number" min="0" value={Math.round(local.margin * 100)}
            onChange={(e) => setLocal({ ...local, margin: (Number(e.target.value) || 0) / 100 })}
            className={`${inputCls} h-9`} />
        </div>

        {[
          ['pageCosts', 'Costo real por hoja (solo para reportes — el cobro usa el precio de impresión)', 'page'],
          ['ringTypes', 'Tipos de anillo', 'ring'],
          ['micaTypes', 'Tipos de mica', 'mica'],
        ].map(([key, label, prefix]) => (
          <div key={key} className="mb-5">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">{label}</p>
              <button onClick={() => addItem(key, prefix)}
                className="text-[11px] font-medium text-indigo-500 dark:text-indigo-400 hover:text-indigo-600">
                + Agregar
              </button>
            </div>
            <div className="flex flex-col gap-2">
              {local[key].map((item) => (
                <div key={item.id} className="flex items-center gap-2">
                  <input type="text" value={item.name} placeholder="Nombre"
                    onChange={(e) => updateList(key, item.id, 'name', e.target.value)}
                    className={`flex-1 ${inputCls}`} />
                  <input type="number" value={item.cost} placeholder="Costo"
                    onChange={(e) => updateList(key, item.id, 'cost', e.target.value)}
                    className={`w-24 ${inputCls}`} />
                  <button onClick={() => removeItem(key, item.id)}
                    className="w-7 h-7 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 flex items-center justify-center text-sm shrink-0">
                    ×
                  </button>
                </div>
              ))}
              {local[key].length === 0 && (
                <p className="text-[11px] text-gray-400 dark:text-white/25">Sin tipos configurados</p>
              )}
            </div>
          </div>
        ))}

        <div className="flex gap-2 mt-2">
          <button onClick={onClose}
            className="flex-1 h-9 rounded-xl text-[12px] font-medium
              bg-black/[0.04] dark:bg-white/[0.05] text-gray-600 dark:text-white/50
              border border-black/[0.08] dark:border-white/[0.08]">
            Cancelar
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 h-9 rounded-xl text-[12px] font-medium text-white disabled:opacity-50"
            style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  )
}

// Modal nota de venta / cotización
function QuoteModal({ cart, discount = 0, onClose }) {
  const printRef = useRef(null)
  const subtotal = cart.reduce((a, i) => a + i.subtotal, 0)
  const total    = Math.round(subtotal - subtotal * (discount / 100))
  const date     = new Date()
  const dateStr  = date.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })

  const handlePrint = () => {
    const content = printRef.current.innerHTML
    const iframe  = document.createElement('iframe')
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:400px;height:700px;border:none'
    document.body.appendChild(iframe)
    const doc = iframe.contentDocument
    doc.open()
    doc.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"/>
      <style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:sans-serif;font-size:12px;color:#111}</style>
    </head><body>${content}</body></html>`)
    doc.close()
    iframe.contentWindow.focus()
    setTimeout(() => { iframe.contentWindow.print(); setTimeout(() => document.body.removeChild(iframe), 1000) }, 400)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.75)' }}>
      <div className="bg-white dark:bg-[#141420] rounded-2xl border border-black/[0.08] dark:border-white/[0.1] overflow-hidden w-full max-w-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
          <div>
            <h3 className="text-[13px] font-medium text-gray-900 dark:text-white">Nota de venta / Cotización</h3>
            <p className="text-[11px] text-gray-400 dark:text-white/30 mt-0.5">{dateStr}</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handlePrint}
              className="px-3 py-1.5 rounded-xl text-[12px] font-medium text-white"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
              Imprimir
            </button>
            <button onClick={onClose}
              className="px-3 py-1.5 rounded-xl text-[12px] font-medium bg-black/[0.05] dark:bg-white/[0.07] text-gray-600 dark:text-white/60">
              Cerrar
            </button>
          </div>
        </div>
        <div className="p-5 overflow-y-auto max-h-[70vh]" ref={printRef}>
          <div style={{fontFamily:'sans-serif',fontSize:'12px',color:'#111',maxWidth:'280px',margin:'0 auto'}}>
            <div style={{textAlign:'center',borderBottom:'1px dashed #ddd',paddingBottom:'10px',marginBottom:'10px'}}>
              <div style={{fontSize:'16px',fontWeight:'600'}}>Punto & Papel</div>
              <div style={{fontSize:'10px',color:'#888'}}>RUT: 78.396.532-1 · San Fernando</div>
              <div style={{fontSize:'11px',fontWeight:'500',marginTop:'4px'}}>COTIZACIÓN</div>
              <div style={{fontSize:'10px',color:'#888'}}>{dateStr}</div>
            </div>
            <table style={{width:'100%',borderCollapse:'collapse',marginBottom:'8px'}}>
              <thead>
                <tr>
                  <th style={{fontSize:'9px',textAlign:'left',paddingBottom:'4px',color:'#aaa',textTransform:'uppercase'}}>Producto</th>
                  <th style={{fontSize:'9px',textAlign:'center',color:'#aaa',textTransform:'uppercase'}}>Cant.</th>
                  <th style={{fontSize:'9px',textAlign:'right',color:'#aaa',textTransform:'uppercase'}}>Total</th>
                </tr>
              </thead>
              <tbody>
                {cart.map((item, i) => (
                  <tr key={i} style={{borderBottom:'1px solid #f5f5f5'}}>
                    <td style={{padding:'4px 0',fontSize:'11px'}}>{item.name}</td>
                    <td style={{padding:'4px 0',fontSize:'11px',textAlign:'center',color:'#555'}}>{item.qty}</td>
                    <td style={{padding:'4px 0',fontSize:'11px',textAlign:'right',fontWeight:'500'}}>{fmt(item.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {discount > 0 && (
              <div style={{display:'flex',justifyContent:'space-between',fontSize:'11px',color:'#555',paddingBottom:'6px'}}>
                <span>Descuento ({discount}%)</span>
                <span>-{fmt(subtotal - total)}</span>
              </div>
            )}
            <div style={{borderTop:'1px solid #eee',paddingTop:'6px',display:'flex',justifyContent:'space-between'}}>
              <span style={{fontSize:'14px',fontWeight:'600'}}>Total</span>
              <span style={{fontSize:'14px',fontWeight:'600',color:'#6366f1'}}>{fmt(total)}</span>
            </div>
            <div style={{textAlign:'center',marginTop:'12px',fontSize:'9px',color:'#aaa'}}>
              Cotización válida por 7 días · No es documento tributario
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function POS() {
  const { user, isAdmin }                 = useAuth()
  // Al cambiar de pantalla o recargar se sigue con la misma venta
  const [saved]                           = useState(() => readPos(user.uid))
  const [cart, setCart]                   = useState(saved.cart)
  const [held, setHeld]                   = useState(saved.held) // ventas en espera
  const [barcode, setBarcode]             = useState('')
  const [search, setSearch]               = useState('')
  const [products, setProducts]           = useState([])
  const [favorites, setFavorites]         = useState([]) // top 8 de los últimos 30 días
  const [mixed, setMixed]                 = useState({}) // montos por medio en pago mixto
  const [payment, setPayment]             = useState('cash')
  const [received, setReceived]           = useState('')
  const [loading, setLoading]             = useState(false)
  const [receipt, setReceipt]             = useState(null)
  const [notFound, setNotFound]           = useState(false)
  const [notice, setNotice]               = useState('') // aviso al agregar (sin stock, sin precio...)
  const [globalDiscount, setGDiscount]    = useState(saved.discount)
  const [scannerActive, setScannerActive] = useState(true)
  const [checkoutError, setCheckoutError] = useState('')
  const [todaySales, setTodaySales]       = useState([])
  const [showHistory, setShowHistory]     = useState(false)
  const [quickService, setQuickService]   = useState(null) // servicio rápido seleccionado
  const [showAnillado, setShowAnillado]           = useState(false)
  const [showAnilladoConfig, setShowAnilladoConfig] = useState(false)
  const [anilladoConfig, setAnilladoConfig]       = useState(null)
  const [showQuote, setShowQuote]         = useState(false)
  const [lastSale, setLastSale]           = useState(null)
  const [services, setServices]           = useState(() => withPrices())
  const [showPrices, setShowPrices]       = useState(false)
  const barcodeRef = useRef(null)
  const searchRef  = useRef(null)
  const checkingOut = useRef(false) // evita cobrar dos veces con doble clic o F9 repetido
  const keysRef     = useRef({})    // versión vigente de lo que usan los atajos

  // Devuelve el cursor al lector: si queda en un botón, el Enter que manda la
  // pistola al final del código volvería a apretar ese botón
  const focusScanner = () => { if (scannerActive) setTimeout(() => barcodeRef.current?.focus(), 50) }

  // Trae precios y stock vigentes, y con ellos pone al día el carrito
  const reloadProducts = async () => {
    const prods = await getProducts()
    setProducts(prods)
    setCart((prev) => refreshCart(prev, prods))
    return prods
  }

  useEffect(() => { writePos(user.uid, { cart, discount: globalDiscount, held }) }, [cart, globalDiscount, held])

  useEffect(() => {
    const loadAll = async () => {
      const [prods, sales] = await Promise.all([reloadProducts(), getSalesToday()])
      setTodaySales(sales)
      // Más vendidos de los últimos 30 días. Mientras no haya ventas no se
      // muestra nada, en vez de rellenar por orden alfabético.
      const counts = await getSalesCounts(() => {
        const from = new Date(); from.setDate(from.getDate() - 29); from.setHours(0, 0, 0, 0)
        return getSalesByRange(from, new Date())
      })
      setFavorites(prods
        .filter((p) => p.stock > 0 && counts[p.id] > 0)
        .sort((a, b) => counts[b.id] - counts[a.id])
        .slice(0, 8))
    }
    loadAll().catch((err) => {
      console.error(err)
      setNotice('No se pudieron cargar los productos. Revisa la conexión y recarga la página.')
    })
    getAnilladoConfig().then(setAnilladoConfig).catch(console.error)
    getSettings().then((cfg) => setServices(withPrices(cfg.servicePrices))).catch(console.error)
    barcodeRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!scannerActive) return
    const handleClick = (e) => {
      // closest: el clic suele caer en el texto de adentro del botón. Con una
      // ventana abierta el cursor se queda en ella.
      if (keysRef.current.modalOpen || e.target.closest('input,button,select,textarea')) return
      barcodeRef.current?.focus()
    }
    document.addEventListener('click', handleClick)
    return () => document.removeEventListener('click', handleClick)
  }, [scannerActive])

  useEffect(() => {
    const handler = (e) => {
      const { closeModal, modalOpen, checkout } = keysRef.current
      if (e.key === 'F9' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault()
        if (!e.repeat && !modalOpen) checkout()
        return
      }
      if (e.key === 'Escape') {
        if (modalOpen) { closeModal(); return }
        setNotice(''); setSearch(''); setBarcode(''); setNotFound(false); setCheckoutError('')
        barcodeRef.current?.focus()
      }
      if (e.key === 'F2') { e.preventDefault(); searchRef.current?.focus() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const filteredProducts = search.length > 1
    ? products.filter((p) => matchesSearch(search, p.name, p.barcode)).slice(0, 8)
    : []

  const addToCart = useCallback((product) => {
    if (product.stock <= 0) {
      setNotice(`"${product.name}" no tiene stock. Si lo tienes en la mano, corrige el stock en Inventario.`)
      return
    }
    const enCarrito = cart.find((i) => i.productId === product.id)
    setNotice(
      enCarrito && enCarrito.qty >= product.stock
        ? `Ya están en el carrito las ${product.stock} unidades disponibles de "${product.name}".`
        : !product.price
          ? `"${product.name}" no tiene precio de venta: se cobraría en $0.`
          : ''
    )
    setCheckoutError('')
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id)
      if (existing) {
        if (existing.qty >= product.stock) return prev
        return prev.map((i) =>
          i.productId === product.id
            ? { ...i, qty: i.qty + 1, subtotal: (i.qty + 1) * i.price * (1 - (i.discount || 0) / 100) }
            : i
        )
      }
      return [...prev, {
        productId: product.id,
        name:      product.name,
        price:     product.price,
        category:  product.category || 'Otros',
        stock:     product.stock,
        minStock:  product.minStock || 5,
        qty:       1,
        discount:  0,
        subtotal:  product.price,
      }]
    })
    setSearch(''); setBarcode(''); setNotFound(false)
    if (scannerActive) setTimeout(() => barcodeRef.current?.focus(), 50)
  }, [scannerActive, cart])

  // Agregar servicio rápido al carrito (sin productId — no descuenta stock)
  // El precio unitario se recalcula con la cantidad total de la línea
  // (ej: 6 + 6 fotocopias = 12 → todas a precio por volumen)
  const addQuickService = (service, qty) => {
    setCart((prev) => {
      const key = `quick-${service.id}`
      const existing = prev.find((i) => i.productId === key)
      if (existing) {
        const newQty   = existing.qty + qty
        const newPrice = getServiceUnitPrice(service, newQty)
        const effPrice = newPrice * (1 - (existing.discount || 0) / 100)
        return prev.map((i) => i.productId === key
          ? { ...i, qty: newQty, price: newPrice, subtotal: newQty * effPrice }
          : i
        )
      }
      const price    = getServiceUnitPrice(service, qty)
      const subtotal = qty * price
      return [...prev, {
        productId: key,
        name:      service.name,
        price,
        category:  'Servicios',
        stock:     9999,
        minStock:  0,
        qty,
        discount:  0,
        subtotal,
        isService: true,
        serviceId: service.id,
      }]
    })
  }

  // Agregar Anillado al carrito como línea propia (cada anillado puede tener
  // hojas/anillo/mica distintos, así que no se fusiona con otra línea igual
  // como sí pasa con los demás servicios rápidos)
  const addAnilladoToCart = ({ name, cost, price }) => {
    setCart((prev) => [...prev, {
      productId: `quick-anillado-${Date.now()}`,
      name,
      price,
      cost, // costo real calculado — queda guardado en el snapshot de la venta
      category: 'Servicios',
      stock:    9999,
      minStock: 0,
      qty:      1,
      discount: 0,
      subtotal: price,
      isService: true,
    }])
  }

  const handleSaveAnilladoConfig = async (cfg) => {
    await saveAnilladoConfig(cfg)
    setAnilladoConfig(cfg)
    setShowAnilladoConfig(false)
  }

  const scanCode = async (code) => {
    // Se limpia antes de consultar para no borrar el código siguiente si se
    // escanea rápido, y se cierra el comprobante de la venta anterior
    setBarcode(''); setNotice(''); setNotFound(false); setReceipt(null)
    try {
      const product = await getProductByBarcode(code)
      if (product) { addToCart(product); return }
      setNotFound(true); setSearch(code)
      // Queda seleccionado para que el próximo código lo reemplace
      setTimeout(() => { searchRef.current?.focus(); searchRef.current?.select() }, 50)
    } catch (err) {
      console.error(err)
      setNotice('No se pudo buscar el código. Revisa la conexión e intenta de nuevo.')
    }
  }

  const handleBarcode = (e) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return
    const code = barcode.trim()
    if (code) scanCode(code)
  }

  // Enter en el buscador: agrega si quedó un solo resultado. Si es un código
  // (la pistola disparó con el cursor aquí), se trata como escaneo.
  const handleSearchKey = (e) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return
    const text = search.trim()
    if (/^\d{6,}$/.test(text)) { setSearch(''); scanCode(text) }
    else if (filteredProducts.length === 1) addToCart(filteredProducts[0])
  }

  const updateQty = (productId, qty) => {
    setCheckoutError('')
    const actual = cart.find((i) => i.productId === productId)
    setNotice(actual && !actual.isService && qty > actual.stock
      ? `Solo quedan ${actual.stock} unidades de "${actual.name}".` : '')
    if (qty <= 0) { setCart((prev) => prev.filter((i) => i.productId !== productId)); return }
    setCart((prev) => prev.map((i) => {
      if (i.productId !== productId) return i
      const safeQty  = i.isService ? qty : Math.min(qty, i.stock)
      // Servicios con precio escalonado: recalcular unitario al cambiar cantidad
      const svc      = i.serviceId && services.find((q) => q.id === i.serviceId)
      const unit     = svc?.bulkPrice ? getServiceUnitPrice(svc, safeQty) : i.price
      const effPrice = unit * (1 - (i.discount || 0) / 100)
      return { ...i, qty: safeQty, price: unit, subtotal: safeQty * effPrice }
    }))
  }

  const updateDiscount = (productId, discount) => {
    const d = Math.min(100, Math.max(0, Number(discount) || 0))
    setCart((prev) => prev.map((i) => {
      if (i.productId !== productId) return i
      return { ...i, discount: d, subtotal: i.qty * (i.price * (1 - d / 100)) }
    }))
  }

  const subtotal       = cart.reduce((acc, i) => acc + i.subtotal, 0)
  const discountAmount = subtotal * (globalDiscount / 100)
  const total          = Math.round(subtotal - discountAmount)
  const ivaAmount      = Math.round(total * 19 / 119)
  const pay            = resolvePayment({ method: payment, total, received, mixed })
  const { change, shortfall } = pay
  const stockErrors    = cart.filter((i) => !i.isService && i.qty > i.stock)

  const resetSale = () => {
    setCart([]); setReceived(''); setMixed({}); setGDiscount(0)
    setNotice(''); setCheckoutError(''); setPayment('cash')
  }

  // Deja la venta actual en espera para atender a otra persona
  const currentAsHeld = () => ({ id: Date.now(), at: new Date().toISOString(), cart, discount: globalDiscount })
  const holdSale = () => {
    if (cart.length === 0) return
    setHeld((prev) => [...prev, currentAsHeld()])
    resetSale(); focusScanner()
  }
  // Si hay otra venta en curso, esa pasa a quedar en espera
  const resumeSale = (sale) => {
    setHeld((prev) => [...prev.filter((h) => h.id !== sale.id), ...(cart.length > 0 ? [currentAsHeld()] : [])])
    resetSale()
    setCart(products.length > 0 ? refreshCart(sale.cart, products) : sale.cart)
    setGDiscount(sale.discount || 0)
    focusScanner()
  }

  const handleCheckout = async () => {
    if (cart.length === 0 || checkingOut.current) return
    if (shortfall > 0) {
      setCheckoutError(`Falta ${fmt(shortfall)} para completar el pago`)
      return
    }
    if (pay.excess > 0) {
      setCheckoutError(`Sobran ${fmt(pay.excess)} en tarjeta o transferencia: corrige los montos`)
      return
    }
    if (stockErrors.length > 0) {
      setCheckoutError(`Stock insuficiente: ${stockErrors.map((i) => i.name).join(', ')}`)
      return
    }
    checkingOut.current = true
    setLoading(true)
    setCheckoutError('')
    try {
      const receiptNumber = Date.now()
      await createSale({
        items:         cart,
        total,
        subtotal,
        discount:      globalDiscount,
        payments:      pay.payments,
        userId:        user.uid,
        receipt:       receiptNumber,
      })
      const saleData = { receiptNumber, items: cart, subtotal, total, discount: globalDiscount,
        payments: pay.payments, received: pay.received, change, time: new Date() }
      setLastSale(saleData)
      setReceipt(saleData)
      resetSale()
      // Descontar lo vendido de lo que se muestra en pantalla
      const sold = new Map(cart.filter((i) => !i.isService).map((i) => [i.productId, i.qty]))
      const discountSold = (list) => list.map((p) =>
        sold.has(p.id) ? { ...p, stock: Math.max(0, p.stock - sold.get(p.id)) } : p)
      setProducts(discountSold); setFavorites(discountSold)
      getSalesToday().then(setTodaySales).catch(console.error)
      if (scannerActive) setTimeout(() => barcodeRef.current?.focus(), 200)
    } catch (err) {
      setCheckoutError(err.message || 'Error al procesar la venta. Intenta de nuevo.')
      console.error(err)
      // Suele ser stock vendido desde otro equipo: se muestra el vigente
      reloadProducts().catch(console.error)
    } finally {
      checkingOut.current = false
      setLoading(false)
    }
  }

  // Los atajos se registran una sola vez; aquí se les deja siempre lo vigente.
  // La configuración de anillado no se cierra con Esc para no perder lo escrito.
  keysRef.current = {
    checkout:  handleCheckout,
    modalOpen: !!(receipt || quickService || showAnillado || showAnilladoConfig || showQuote || showHistory || showPrices),
    closeModal: () => {
      setReceipt(null); setQuickService(null); setShowAnillado(false)
      setShowQuote(false); setShowHistory(false)
      focusScanner()
    },
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">Punto de venta</h1>
          <div className="flex items-center gap-3 mt-0.5">
            <span className="text-[11px] text-gray-400 dark:text-white/30 flex items-center gap-1.5">
              <KbdHint keys={['F2']} /> buscar
            </span>
            <span className="text-gray-300 dark:text-white/15">·</span>
            <span className="text-[11px] text-gray-400 dark:text-white/30 flex items-center gap-1.5">
              <KbdHint keys={['Esc']} /> limpiar
            </span>
            <span className="text-gray-300 dark:text-white/15">·</span>
            <span className="text-[11px] text-gray-400 dark:text-white/30 flex items-center gap-1.5">
              <KbdHint keys={['F9']} /> cobrar
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Última venta */}
          {lastSale && (
            <button onClick={() => setReceipt(lastSale)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium border transition-all
                border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10">
              ↩ Última venta {fmt(lastSale.total)}
            </button>
          )}
          {/* Historial del día */}
          <button onClick={() => setShowHistory((v) => !v)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-[12px] font-medium border transition-all ${
              showHistory
                ? 'border-indigo-500/30 text-indigo-600 dark:text-indigo-400 bg-indigo-500/10'
                : 'border-black/[0.08] dark:border-white/[0.08] text-gray-500 dark:text-white/40 bg-black/[0.04] dark:bg-white/[0.04]'
            }`}>
            🕐 Ventas hoy ({todaySales.length})
          </button>
          {/* Scanner */}
          <button
            onClick={() => setScannerActive((v) => { if (!v) setTimeout(() => barcodeRef.current?.focus(), 50); return !v })}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-[12px] font-medium border transition-all ${
              scannerActive
                ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                : 'border-black/[0.08] dark:border-white/[0.08] text-gray-500 dark:text-white/40 bg-black/[0.04] dark:bg-white/[0.04]'
            }`}>
            <span className={`w-2 h-2 rounded-full ${scannerActive ? 'bg-emerald-500 animate-pulse' : 'bg-gray-300 dark:bg-white/20'}`} />
            {scannerActive ? 'Pistola activa' : 'Pistola inactiva'}
          </button>
          <Badge variant={cart.length > 0 ? 'ok' : 'default'}>
            {cart.length} ítem{cart.length !== 1 ? 's' : ''}
          </Badge>
        </div>
      </div>

      {/* Servicios rápidos */}
      <Card>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[12px] font-medium text-gray-900 dark:text-white/80">
            Servicios rápidos
          </h3>
          {isAdmin
            ? <button onClick={() => setShowPrices(true)}
                className="text-[11px] font-medium text-indigo-500 dark:text-indigo-400 hover:text-indigo-600">⚙ Precios</button>
            : <span className="text-[10px] text-gray-400 dark:text-white/25">Toca para ingresar cantidad</span>}
        </div>
        <div className="grid grid-cols-3 lg:grid-cols-6 gap-2">
          {services.map((svc) => {
            const isAnillado = svc.id === 'anillado'
            const price = getServiceUnitPrice(svc, 1)
            return (
              <button key={svc.id}
                onClick={() => isAnillado ? setShowAnillado(true) : setQuickService(svc)}
                className="flex flex-col items-center gap-1 p-3 rounded-xl transition-all text-center
                  bg-black/[0.02] dark:bg-white/[0.03]
                  hover:bg-indigo-500/10 hover:border-indigo-500/30
                  border border-black/[0.05] dark:border-white/[0.05]">
                <span className="text-xl">{svc.icon}</span>
                <span className="text-[11px] font-medium text-gray-700 dark:text-white/70 leading-tight">{svc.name}</span>
                <span className="text-[10px] text-gray-400 dark:text-white/30 tabular-nums">
                  {isAnillado
                    ? 'Según desglose'
                    : svc.bulkPrice
                      ? `${fmt(price)}/u · ${fmt(svc.bulkPrice)} +${BULK_MIN_QTY - 1}`
                      : `${fmt(price)}/u`}
                </span>
              </button>
            )
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-4">
        <div className="flex flex-col gap-4">

          {/* Favoritos */}
          {favorites.length > 0 && (
            <Card>
              <h3 className="text-[12px] font-medium text-gray-900 dark:text-white/80 mb-3">
                ⭐ Más vendidos (30 días)
              </h3>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                {favorites.map((p) => (
                  <button key={p.id} onClick={() => addToCart(p)}
                    disabled={p.stock <= 0}
                    className="flex flex-col gap-0.5 p-3 rounded-xl text-left transition-all
                      bg-black/[0.02] dark:bg-white/[0.03]
                      hover:bg-indigo-500/10 hover:border-indigo-500/30
                      border border-black/[0.05] dark:border-white/[0.05]
                      disabled:opacity-40 disabled:cursor-not-allowed">
                    <p className="text-[12px] font-medium text-gray-900 dark:text-white truncate">{p.name}</p>
                    <p className="text-[13px] font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">{fmt(p.price)}</p>
                    <Badge variant={p.stock <= 0 ? 'danger' : p.stock <= (p.minStock||5) ? 'low' : 'ok'}>
                      Stock: {p.stock}
                    </Badge>
                  </button>
                ))}
              </div>
            </Card>
          )}

          {/* Search */}
          <Card>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-white/30 flex items-center gap-2">
                    <span className={`w-1.5 h-1.5 rounded-full ${scannerActive ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-white/20'}`} />
                    Código de barras / QR
                    <Tooltip text="Conecta la pistola por USB. Al escanear, el producto se agrega automáticamente." />
                  </label>
                  <KbdHint keys={['Enter']} />
                </div>
                <input ref={barcodeRef} type="text" value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  onKeyDown={handleBarcode}
                  onFocus={() => setScannerActive(true)}
                  placeholder={scannerActive ? 'Listo para escanear...' : 'Escribe el código y presiona Enter'}
                  className="h-11 rounded-xl px-3 text-sm w-full bg-black/[0.04] dark:bg-white/[0.05]
                    text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25
                    focus:outline-none focus:ring-2 transition-all
                    border border-black/[0.08] dark:border-white/[0.08] focus:ring-indigo-500/30" />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-white/30">
                  Buscar por nombre <Tooltip text="Escribe al menos 2 letras." />
                </label>
                <input ref={searchRef} type="text" value={search}
                  onChange={(e) => { setSearch(e.target.value); setNotFound(false) }}
                  onKeyDown={handleSearchKey}
                  placeholder="Nombre del producto..."
                  className="h-10 rounded-xl px-3 text-sm w-full bg-black/[0.04] dark:bg-white/[0.05]
                    border border-black/[0.08] dark:border-white/[0.08]
                    text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25
                    focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
              </div>
            </div>

            {notice && (
              <p role="alert" className="mt-2 text-[13px] font-medium text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                {notice}
              </p>
            )}

            {notFound && (
              <p className="mt-2 text-[12px] text-amber-500 dark:text-amber-400 bg-amber-500/10 rounded-lg px-3 py-2">
                Código no encontrado. Busca por nombre o agrégalo al inventario.
              </p>
            )}

            {filteredProducts.length > 0 && (
              <div className="mt-3 flex flex-col gap-1">
                {filteredProducts.map((p) => (
                  <button key={p.id} onClick={() => addToCart(p)} disabled={p.stock <= 0}
                    className="flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-all
                      bg-black/[0.02] dark:bg-white/[0.03]
                      hover:bg-black/[0.05] dark:hover:bg-white/[0.07]
                      border border-black/[0.05] dark:border-white/[0.05]
                      disabled:opacity-40 disabled:cursor-not-allowed">
                    <div>
                      <p className="text-[13px] font-medium text-gray-900 dark:text-white">{p.name}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <p className="text-[11px] text-gray-400 dark:text-white/30">{p.category}</p>
                        <Badge variant={p.stock <= 0 ? 'danger' : p.stock <= (p.minStock||5) ? 'low' : 'ok'}>
                          Stock: {p.stock}
                        </Badge>
                      </div>
                    </div>
                    <span className="text-[13px] font-semibold text-gray-900 dark:text-white tabular-nums ml-3">
                      {fmt(p.price)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {search.length > 1 && filteredProducts.length === 0 && !notFound && (
              <p className="mt-2 text-[12px] text-gray-400 dark:text-white/25 text-center py-2">
                Sin resultados para "{search}"
              </p>
            )}
          </Card>

          {/* Ventas en espera */}
          {held.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap px-4 py-3 rounded-2xl bg-amber-500/[0.08] border border-amber-500/20">
              <span className="text-[12px] font-medium text-amber-600 dark:text-amber-400">En espera:</span>
              {held.map((h) => (
                <button key={h.id} onClick={() => resumeSale(h)}
                  title={h.cart.map((i) => `${i.qty} × ${i.name}`).join('\n')}
                  className="px-3 py-1.5 rounded-xl text-[12px] font-medium tabular-nums border border-amber-500/30
                    bg-white dark:bg-white/[0.06] text-gray-700 dark:text-white/70 hover:bg-amber-500/10">
                  {new Date(h.at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })} · {plural(h.cart.length, 'ítem')} ·{' '}
                  {fmt(h.cart.reduce((a, i) => a + i.subtotal, 0) * (1 - (h.discount || 0) / 100))}
                </button>
              ))}
            </div>
          )}

          {/* Cart */}
          <Card>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-1">
                <h3 className="text-[13px] font-medium text-gray-900 dark:text-white/80">Carrito</h3>
                <Tooltip text="Escribe la cantidad o ajústala con + y –." />
              </div>
              <div className="flex items-center gap-3">
                {cart.length > 0 && (
                  <button onClick={() => setShowQuote(true)}
                    className="text-[11px] text-indigo-500 dark:text-indigo-400 hover:text-indigo-600 transition-colors">
                    📋 Cotización
                  </button>
                )}
                {cart.length > 0 && (
                  <button onClick={holdSale}
                    className="text-[11px] text-amber-600 dark:text-amber-400 hover:text-amber-700">
                    ⏸ En espera
                  </button>
                )}
                {cart.length > 0 && (
                  <button onClick={() => { resetSale(); focusScanner() }}
                    className="text-[11px] text-red-400 hover:text-red-500">
                    Vaciar todo
                  </button>
                )}
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="text-center py-10">
                <p className="text-sm text-gray-400 dark:text-white/25">Carrito vacío</p>
                <p className="text-[11px] text-gray-300 dark:text-white/15 mt-1">
                  {scannerActive ? 'Escanea un código QR o de barras' : 'Busca o escribe un código de producto'}
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-[1fr_104px_72px_90px] gap-2 mb-2">
                  {['Producto','Cant.','Desc. %','Subtotal'].map((h) => (
                    <span key={h} className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-white/25">{h}</span>
                  ))}
                </div>
                <div className="flex flex-col gap-1">
                  {cart.map((item) => {
                    const hasStockError = !item.isService && item.qty > item.stock
                    return (
                      <div key={item.productId}
                        className={`grid grid-cols-[1fr_104px_72px_90px] gap-2 items-center py-2
                          border-b border-black/[0.05] dark:border-white/[0.05] last:border-none
                          ${hasStockError ? 'bg-red-500/[0.04] rounded-lg px-1' : ''}`}>
                        <div className="min-w-0">
                          <p className="text-[12px] text-gray-800 dark:text-white/80 truncate">{item.name}</p>
                          <p className="text-[10px] text-gray-400 dark:text-white/30">{fmt(item.price)} c/u</p>
                          {hasStockError && (
                            <p className="text-[10px] text-red-500 font-medium">Stock insuficiente — disponible: {item.stock}</p>
                          )}
                          {!item.price && (
                            <p className="text-[10px] text-red-500 font-medium">Sin precio de venta</p>
                          )}
                          {!hasStockError && !item.isService && item.stock <= item.minStock && (
                            <span className="text-[10px] text-amber-500">Stock bajo: {item.stock} uds.</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => { updateQty(item.productId, item.qty - 1); focusScanner() }}
                            className="w-6 h-6 rounded-lg bg-black/[0.06] dark:bg-white/[0.08]
                              text-gray-600 dark:text-white/60 flex items-center justify-center hover:bg-black/10 text-sm">–</button>
                          <QtyInput qty={item.qty} error={hasStockError}
                            onChange={(q) => updateQty(item.productId, q)}
                            onDone={focusScanner}
                            onScan={scanCode} />
                          <button onClick={() => { updateQty(item.productId, item.qty + 1); focusScanner() }}
                            disabled={!item.isService && item.qty >= item.stock}
                            className="w-6 h-6 rounded-lg bg-black/[0.06] dark:bg-white/[0.08]
                              text-gray-600 dark:text-white/60 flex items-center justify-center hover:bg-black/10 text-sm disabled:opacity-30">+</button>
                        </div>
                        <div className="flex items-center gap-1">
                          <input type="number" min="0" max="100" value={item.discount || ''}
                            onChange={(e) => updateDiscount(item.productId, e.target.value)}
                            placeholder="0"
                            className="w-full h-7 rounded-lg px-2 text-[12px] text-center
                              bg-black/[0.04] dark:bg-white/[0.05]
                              border border-black/[0.08] dark:border-white/[0.08]
                              text-gray-900 dark:text-white
                              focus:outline-none focus:ring-1 focus:ring-indigo-500/30" />
                          <span className="text-[11px] text-gray-400 dark:text-white/30">%</span>
                        </div>
                        <span className="text-[13px] font-semibold text-gray-900 dark:text-white text-right tabular-nums">
                          {fmt(item.subtotal)}
                        </span>
                      </div>
                    )
                  })}
                </div>
                <div className="flex items-center gap-3 mt-3 pt-3 border-t border-black/[0.07] dark:border-white/[0.07]">
                  <span className="text-[12px] text-gray-500 dark:text-white/40 flex-1">
                    Descuento general <Tooltip text="% sobre el total de la venta." />
                  </span>
                  <div className="flex items-center gap-1">
                    <input type="number" min="0" max="100" value={globalDiscount || ''}
                      onChange={(e) => setGDiscount(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                      placeholder="0"
                      className="w-16 h-7 rounded-lg px-2 text-[12px] text-center
                        bg-black/[0.04] dark:bg-white/[0.05]
                        border border-black/[0.08] dark:border-white/[0.08]
                        text-gray-900 dark:text-white
                        focus:outline-none focus:ring-1 focus:ring-indigo-500/30" />
                    <span className="text-[11px] text-gray-400 dark:text-white/30">%</span>
                  </div>
                  {globalDiscount > 0 && (
                    <span className="text-[12px] text-red-400 tabular-nums">-{fmt(subtotal * globalDiscount / 100)}</span>
                  )}
                </div>
              </>
            )}
          </Card>
        </div>

        {/* Right — cobro */}
        <div className="flex flex-col gap-4">
          <Card>
            <h3 className="text-[13px] font-medium text-gray-900 dark:text-white/80 mb-4">Cobro</h3>
            <div className="flex flex-col gap-2 mb-4">
              <p className="text-[11px] uppercase tracking-widest text-gray-400 dark:text-white/30">Forma de pago</p>
              <div className="flex flex-col gap-1.5">
                {[...PAYMENT_METHODS, { key: 'mixed', label: 'Pago mixto', hint: 'Más de un medio' }].map((m) => (
                  <button key={m.key} onClick={() => { setPayment(m.key); if (m.key !== 'mixed') focusScanner() }}
                    className={`h-10 rounded-xl text-sm font-medium transition-all flex items-center justify-between px-4
                      ${payment === m.key
                        ? 'text-white'
                        : 'bg-black/[0.04] dark:bg-white/[0.04] text-gray-600 dark:text-white/50 border border-black/[0.08] dark:border-white/[0.08] hover:bg-black/[0.07]'
                      }`}
                    style={payment === m.key ? { background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' } : {}}>
                    <span>{m.label}</span>
                    {payment === m.key && <span className="text-[10px] opacity-70">{m.hint}</span>}
                  </button>
                ))}
              </div>
            </div>

            {payment === 'mixed' && (
              <div className="flex flex-col gap-1.5 mb-4">
                {PAYMENT_METHODS.map((m) => {
                  const rest = Math.max(0, total - PAYMENT_METHODS.reduce((a, o) => a + (o.key === m.key ? 0 : Number(mixed[o.key]) || 0), 0))
                  return (
                    <div key={m.key} className="flex items-center gap-2">
                      <label htmlFor={`mixto-${m.key}`} className="w-24 text-[12px] text-gray-600 dark:text-white/60">{m.label}</label>
                      <input id={`mixto-${m.key}`} type="number" min="0" value={mixed[m.key] || ''} placeholder="0"
                        onChange={(e) => setMixed({ ...mixed, [m.key]: e.target.value })}
                        className="flex-1 min-w-0 h-9 rounded-lg px-3 text-sm bg-black/[0.04] dark:bg-white/[0.05]
                          border border-black/[0.08] dark:border-white/[0.08] text-gray-900 dark:text-white
                          focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
                      <button onClick={() => setMixed({ ...mixed, [m.key]: String(rest || '') })} title="Poner aquí lo que falta"
                        className="h-9 px-2 rounded-lg text-[11px] font-medium text-indigo-500 dark:text-indigo-400 bg-indigo-500/10">
                        Resto
                      </button>
                    </div>
                  )
                })}
                {total > 0 && (
                  <div className={`flex items-center justify-between px-3 py-2 rounded-xl text-[12px] font-medium ${
                    shortfall > 0 || pay.excess > 0 ? 'bg-red-500/10 text-red-500' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'}`}>
                    <span>{shortfall > 0 ? 'Falta' : pay.excess > 0 ? 'Sobra' : change > 0 ? 'Vuelto' : 'Completo'}</span>
                    <span className="text-[16px] font-semibold tabular-nums">
                      {fmt(shortfall || pay.excess || change || total)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {payment === 'cash' && (
              <div className="flex flex-col gap-1 mb-4">
                <label className="text-[11px] uppercase tracking-widest text-gray-400 dark:text-white/30">
                  Monto recibido <Tooltip text="Ingresa lo que entregó el cliente." />
                </label>
                <input type="number" value={received} onChange={(e) => setReceived(e.target.value)}
                  placeholder={String(total)}
                  className="h-10 rounded-xl px-3 text-sm w-full bg-black/[0.04] dark:bg-white/[0.05]
                    border border-black/[0.08] dark:border-white/[0.08]
                    text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25
                    focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
                {total > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {[{ label: 'Justo', value: total }, ...suggestedCash(total).map((v) => ({ label: fmt(v), value: v }))].map((o) => (
                      <button key={o.label} onClick={() => { setReceived(String(o.value)); focusScanner() }}
                        className={`flex-1 h-9 px-2 rounded-lg text-[12px] font-medium tabular-nums whitespace-nowrap border transition-all ${
                          Number(received) === o.value
                            ? 'border-indigo-500/40 text-indigo-600 dark:text-indigo-400 bg-indigo-500/10'
                            : 'border-black/[0.08] dark:border-white/[0.08] text-gray-600 dark:text-white/60 bg-black/[0.04] dark:bg-white/[0.04] hover:bg-black/[0.07]'
                        }`}>
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
                {received && (
                  <div className={`flex items-center justify-between px-3 py-2 rounded-xl mt-1 ${
                    shortfall > 0 ? 'bg-red-500/10' : 'bg-emerald-500/10'
                  }`}>
                    <span className="text-[12px] font-medium text-gray-700 dark:text-white/70">
                      {shortfall > 0 ? 'Falta' : 'Vuelto'}
                    </span>
                    <span className={`text-[18px] font-semibold tabular-nums ${
                      shortfall > 0 ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'
                    }`}>
                      {fmt(shortfall > 0 ? shortfall : change)}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col gap-1 mb-4 pt-3 border-t border-black/[0.07] dark:border-white/[0.07]">
              <div className="flex justify-between text-[12px]">
                <span className="text-gray-500 dark:text-white/40">Subtotal</span>
                <span className="text-gray-700 dark:text-white/60 tabular-nums">{fmt(subtotal)}</span>
              </div>
              {globalDiscount > 0 && (
                <div className="flex justify-between text-[12px]">
                  <span className="text-gray-500 dark:text-white/40">Descuento ({globalDiscount}%)</span>
                  <span className="text-red-400 tabular-nums">-{fmt(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[12px]">
                <span className="text-gray-500 dark:text-white/40">IVA 19% incluido</span>
                <span className="text-gray-500 dark:text-white/40 tabular-nums">{fmt(ivaAmount)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-black/[0.07] dark:border-white/[0.07] mt-1">
                <span className="text-sm font-medium text-gray-700 dark:text-white/80">Total</span>
                <span className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white tabular-nums">
                  {fmt(total)}
                </span>
              </div>
            </div>

            {checkoutError && (
              <div className="mb-3 px-3 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20">
                <p className="text-[12px] text-red-500 font-medium">{checkoutError}</p>
              </div>
            )}

            <Button
              onClick={handleCheckout}
              disabled={cart.length === 0 || loading || stockErrors.length > 0 || shortfall > 0 || pay.excess > 0}
              className="w-full h-12 text-sm">
              {loading ? 'Procesando...'
                : stockErrors.length > 0 ? 'Stock insuficiente'
                : cart.length === 0 ? 'Agrega productos'
                : `Cobrar ${fmt(total)}`}
            </Button>
          </Card>

          <Card>
            <h3 className="text-[12px] font-medium text-gray-500 dark:text-white/40 mb-3">Resumen del carrito</h3>
            <div className="flex flex-col gap-1.5">
              {[
                ['Productos distintos', cart.length],
                ['Unidades totales',    cart.reduce((a, i) => a + i.qty, 0)],
                ['Precio promedio',     cart.length ? fmt(Math.round(subtotal / cart.reduce((a, i) => a + i.qty, 0))) : '—'],
              ].map(([label, val]) => (
                <div key={label} className="flex items-center justify-between">
                  <span className="text-[11px] text-gray-400 dark:text-white/30">{label}</span>
                  <span className="text-[12px] font-medium text-gray-700 dark:text-white/60">{val}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Modal servicio rápido */}
      {quickService && (
        <QuickServiceModal
          service={quickService}
          onAdd={addQuickService}
          onClose={() => { setQuickService(null); focusScanner() }}
        />
      )}

      {/* Modal Anillado (desglose de costos) */}
      {showAnillado && anilladoConfig && (
        <AnilladoModal
          config={anilladoConfig}
          services={services}
          onAdd={addAnilladoToCart}
          onClose={() => { setShowAnillado(false); focusScanner() }}
          onOpenConfig={isAdmin ? () => { setShowAnillado(false); setShowAnilladoConfig(true) } : null}
        />
      )}

      {/* Modal configuración de costos de Anillado */}
      {showAnilladoConfig && anilladoConfig && (
        <AnilladoConfigModal
          config={anilladoConfig}
          onSave={handleSaveAnilladoConfig}
          onClose={() => setShowAnilladoConfig(false)}
        />
      )}

      {showPrices && (
        <ServicePricesModal
          services={services.filter((s) => s.id !== 'anillado')}
          minBulkQty={BULK_MIN_QTY}
          onSave={async (prices) => {
            await saveSettings({ servicePrices: prices })
            setServices(withPrices(prices)); setShowPrices(false); focusScanner()
          }}
          onClose={() => { setShowPrices(false); focusScanner() }}
        />
      )}

      {/* Modal cotización */}
      {showQuote && cart.length > 0 && (
        <QuoteModal cart={cart} discount={globalDiscount} onClose={() => setShowQuote(false)} />
      )}

      {/* Panel historial del día */}
      {showHistory && (
        <div className="fixed inset-0 z-50 flex justify-end"
          style={{ background: 'rgba(0,0,0,0.5)' }}
          onClick={(e) => e.target === e.currentTarget && setShowHistory(false)}>
          <div className="w-full max-w-sm bg-white dark:bg-[#141420] h-full overflow-y-auto
            border-l border-black/[0.08] dark:border-white/[0.1] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4
              border-b border-black/[0.07] dark:border-white/[0.07] sticky top-0 bg-white dark:bg-[#141420]">
              <div>
                <h3 className="text-[14px] font-semibold text-gray-900 dark:text-white">Ventas de hoy</h3>
                <p className="text-[11px] text-gray-400 dark:text-white/30 mt-0.5">
                  {todaySales.length} transacciones · {fmt(todaySales.reduce((a,s) => a + s.total, 0))}
                </p>
              </div>
              <button onClick={() => setShowHistory(false)}
                className="w-7 h-7 rounded-lg bg-black/[0.05] dark:bg-white/[0.07]
                  text-gray-500 dark:text-white/50 flex items-center justify-center text-sm">✕</button>
            </div>
            <div className="flex flex-col p-4 gap-2">
              {todaySales.length === 0 ? (
                <p className="text-[12px] text-gray-400 dark:text-white/30 text-center py-8">Sin ventas aún</p>
              ) : (
                todaySales.map((s) => (
                  <div key={s.id} className="flex items-start justify-between py-2.5 px-3 rounded-xl
                    bg-black/[0.02] dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/[0.05]">
                    <div className="min-w-0 mr-2">
                      <p className="text-[12px] font-medium text-gray-800 dark:text-white/80 truncate">
                        {s.items?.map((i) => i.name).join(', ').slice(0, 40) || 'Venta'}
                      </p>
                      <p className="text-[10px] text-gray-400 dark:text-white/30 mt-0.5">
                        {fmtTime(s.createdAt)} · {paymentLabel(s.paymentMethod)}
                      </p>
                    </div>
                    <span className="text-[13px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                      {fmt(s.total)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {receipt && <Receipt receipt={receipt} onClose={() => { setReceipt(null); focusScanner() }} />}
    </div>
  )
}
