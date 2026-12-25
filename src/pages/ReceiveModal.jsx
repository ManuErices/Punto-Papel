import { useState } from 'react'
import { receivePurchase } from '../firebase/purchases'
import { Modal, Button, Badge, Notice, inputCls } from '../components/ui'
import ProductPicker from '../components/ProductPicker'
import { fmt, plural } from '../lib/format'
import { normalize } from '../lib/text'
import { pendingQty } from '../lib/purchaseStatus'
import { marginOf, suggestPrice } from '../lib/pricing'

// Los ítems sin vincular (facturas del SII, PDF) se cruzan por código o por
// nombre, para sumar al producto existente en vez de crear un duplicado
export function findMatch(item, products) {
  if (item.productId) return products.find((p) => p.id === item.productId) || null
  const code = String(item.barcode || '').trim()
  return (code && products.find((p) => p.barcode === code)) ||
    products.find((p) => normalize(p.name) === normalize(item.name)) || null
}

export default function ReceiveModal({ purchase, products, targetMargin, userId, onClose, onReceived }) {
  const [lines, setLines] = useState(() => purchase.items.map((item) => {
    const prod = findMatch(item, products)
    return { receiveQty: String(pendingQty(item)), productId: prod?.id || null, salePrice: String(item.salePrice || prod?.price || '') }
  }))
  const [close, setClose]   = useState(null) // solo si falta mercadería: true = cerrar la orden
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')

  const update = (idx, data) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...data } : l)))

  const incomplete = purchase.items.some((item, i) => Number(lines[i].receiveQty) < pendingQty(item))
  const nothing    = lines.every((l) => !Number(l.receiveQty))
  const missing    = nothing && !(purchase.status === 'parcial' && close)
    ? 'Indica cuánto llegó de al menos un producto.'
    : incomplete && close === null ? 'Falta mercadería: elige qué hacer con lo que no llegó.' : ''

  const handleConfirm = async () => {
    setSaving(true); setError('')
    try {
      onReceived(await receivePurchase(purchase.id, lines.map((l) => ({
        receiveQty: Number(l.receiveQty) || 0, productId: l.productId, salePrice: Number(l.salePrice) || 0,
      })), { close: !!close, userId }))
    } catch (err) {
      console.error(err)
      setError(err.message || 'No se pudo registrar la recepción.')
      setSaving(false)
    }
  }

  return (
    <Modal title="Recibir mercadería" subtitle={`${purchase.supplier} — el stock y los costos se actualizan al confirmar`}
      onClose={onClose} locked={saving} size="max-w-2xl">
      <div className="flex flex-col gap-2 max-h-[55vh] overflow-y-auto pr-1">
        {purchase.items.map((item, idx) => {
          const line = lines[idx]
          const max  = pendingQty(item)
          if (max === 0) return null
          const prod  = products.find((p) => p.id === line.productId)
          const pack  = item.packSize > 0 ? item.packSize : 1
          const units = (Number(line.receiveQty) || 0) * pack
          const cost  = Math.round((item.unitCost || 0) / pack)
          const price = Number(line.salePrice) || 0
          const hint  = suggestPrice(cost, targetMargin)
          const margin = marginOf(price, cost)
          return (
            <div key={idx} className="p-3 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/[0.05]">
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <p className="text-[13px] font-medium text-gray-900 dark:text-white">{item.name}</p>
                {!prod && <Badge variant="low">Nuevo</Badge>}
                {pack > 1 && <span className="text-[11px] text-indigo-500">paquetes de {pack}</span>}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-[110px_1fr_130px] gap-2 items-end">
                <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-gray-400 dark:text-white/30">
                  Llegó (de {max})
                  <input type="number" min="0" max={max} value={line.receiveQty} aria-label={`Cantidad recibida ${item.name}`}
                    onChange={(e) => update(idx, { receiveQty: e.target.value === '' ? '' : String(Math.min(max, Math.max(0, Math.floor(Number(e.target.value) || 0)))) })}
                    className={inputCls} />
                </label>
                <div className="flex flex-col gap-1 order-last sm:order-none col-span-2 sm:col-span-1">
                  <span className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-white/30">Sumar al producto</span>
                  <ProductPicker products={products} value={line.productId} placeholder="Se creará como nuevo — o búscalo aquí"
                    onChange={(id) => update(idx, { productId: id, salePrice: String(products.find((p) => p.id === id)?.price || line.salePrice) })} />
                </div>
                <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-gray-400 dark:text-white/30">
                  Precio venta
                  <input type="number" min="0" value={line.salePrice} placeholder="0" aria-label={`Precio de venta ${item.name}`}
                    onChange={(e) => update(idx, { salePrice: e.target.value })} className={inputCls} />
                </label>
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap mt-2 text-[11px] text-gray-500 dark:text-white/40">
                <span>
                  {prod ? `Stock: ${prod.stock} → ${prod.stock + units}` : `Se creará con stock ${units}`} · costo {fmt(cost)}
                  {margin !== null && <span className={margin < 0 ? 'text-red-500 font-medium' : ''}> · margen {margin}%</span>}
                  {prod && price > 0 && price !== prod.price && <span className="text-amber-500"> · hoy se vende a {fmt(prod.price)}</span>}
                </span>
                <span className="flex gap-3">
                  {line.productId && <button onClick={() => update(idx, { productId: null })} className="text-gray-400 hover:text-gray-600">Crear como nuevo</button>}
                  {hint > 0 && hint !== price && (
                    <button onClick={() => update(idx, { salePrice: String(hint) })} className="font-medium text-indigo-500 dark:text-indigo-400">
                      Usar {fmt(hint)} ({targetMargin}%)
                    </button>
                  )}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      {incomplete && (
        <div className="mt-3 p-3 rounded-xl bg-amber-500/[0.08] border border-amber-500/20 text-[12px] text-gray-700 dark:text-white/70">
          <p className="font-medium mb-1.5">Llegó menos de lo pedido. ¿Qué pasa con el resto?</p>
          <label className="flex items-center gap-2 py-0.5">
            <input type="radio" name="resto" checked={close === false} onChange={() => setClose(false)} />
            Llegará después — dejar la orden abierta
          </label>
          <label className="flex items-center gap-2 py-0.5">
            <input type="radio" name="resto" checked={close === true} onChange={() => setClose(true)} />
            No llegará — cerrar la orden y ajustar su total
          </label>
        </div>
      )}
      {error && <Notice variant="error" className="mt-3">{error}</Notice>}
      {missing && <p className="mt-3 text-[12px] text-amber-600 dark:text-amber-400">{missing}</p>}
      <div className="flex gap-2 mt-4">
        <Button onClick={onClose} variant="secondary" className="flex-1" disabled={saving}>Cancelar</Button>
        <Button onClick={handleConfirm} disabled={saving || !!missing} className="flex-1">
          {saving ? 'Actualizando...' : `Confirmar recepción${nothing ? '' : ` (${plural(lines.filter((l) => Number(l.receiveQty)).length, 'producto')})`}`}
        </Button>
      </div>
    </Modal>
  )
}
