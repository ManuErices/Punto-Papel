import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { createPurchase, getPurchases } from '../firebase/purchases'
import { getProducts } from '../firebase/products'
import { getSuppliers, supplierNames } from '../firebase/suppliers'
import { getSettings, saveSettings } from '../firebase/settings'
import { useAuth } from '../context/AuthContext'
import { Card, Button, Badge, Modal, Notice, Spinner, Stat, Chips, Field, inputCls } from '../components/ui'
import { emptyItem, ItemRow, itemFromProduct, orderProblem, toPurchaseItems } from './PurchaseItemRow'
import { prorateShipping } from '../lib/proration'
import { fmt, fmtDate, plural } from '../lib/format'
import { matchesSearch } from '../lib/text'
import { PURCHASE_STATUS, isOpenPurchase, purchasesTotal } from '../lib/purchaseStatus'
import { DEFAULT_TARGET_MARGIN } from '../lib/pricing'
import ImportPedidoModal from './ImportPedidoModal'
import PurchaseDetailModal from './PurchaseDetailModal'
import ReceiveModal from './ReceiveModal'
import ReorderModal from './ReorderModal'
import BarcodeLabelsModal from './BarcodeLabelsModal'

const emptyOrder = (supplier = '') => ({ supplier, notes: '', shippingCost: '', items: [emptyItem()] })

function OrderForm({ initial, products, supplierOptions, targetMargin, userId, onClose, onCreated }) {
  const [order, setOrder]   = useState(initial)
  const [tried, setTried]   = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const { supplier, notes, shippingCost, items } = order

  const set      = (data) => setOrder((prev) => ({ ...prev, ...data }))
  const total    = items.reduce((a, i) => a + (i.subtotal || 0), 0)
  const problem  = orderProblem(supplier, items)

  const handleCreate = async () => {
    setTried(true)
    if (problem) return
    setSaving(true); setError('')
    try {
      await createPurchase({
        supplier, notes, shippingCost: Number(shippingCost) || 0,
        items: toPurchaseItems(items), total, userId,
      })
      onCreated()
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar la orden. Revisa la conexión e intenta de nuevo.')
      setSaving(false)
    }
  }

  return (
    <Modal title="Nueva orden de compra" onClose={onClose} locked size="max-w-2xl">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <Field label="Proveedor *">
          <input list="proveedores-orden" value={supplier} onChange={(e) => set({ supplier: e.target.value })}
            placeholder="Elige o escribe uno nuevo" className={inputCls} />
          <datalist id="proveedores-orden">{supplierOptions.map((s) => <option key={s} value={s} />)}</datalist>
        </Field>
        <Field label="Notas">
          <input value={notes} onChange={(e) => set({ notes: e.target.value })} placeholder="N° factura, referencia..." className={inputCls} />
        </Field>
        <Field label="Envío (se prorratea)">
          <input type="number" min="0" value={shippingCost} placeholder="0" className={inputCls}
            onChange={(e) => set({ shippingCost: e.target.value, items: prorateShipping(items, e.target.value) })} />
        </Field>
      </div>

      <div className="flex flex-col gap-2">
        {items.map((item) => (
          <ItemRow key={item._key} item={item} products={products} targetMargin={targetMargin}
            onChange={(updated) => set({ items: items.map((i) => (i._key === item._key ? updated : i)) })}
            onRemove={() => set({ items: prorateShipping(items.filter((i) => i._key !== item._key), shippingCost) })} />
        ))}
      </div>
      <button onClick={() => set({ items: [...items, emptyItem()] })}
        className="mt-2 text-[12px] font-medium text-indigo-500 dark:text-indigo-400">+ Agregar producto</button>

      <div className="flex justify-between items-center mt-3 pt-3 border-t border-black/[0.07] dark:border-white/[0.07]">
        <span className="text-[12px] text-gray-500 dark:text-white/40">
          Total orden{Number(shippingCost) > 0 ? ` (incluye ${fmt(shippingCost)} de envío)` : ''}
        </span>
        <span className="text-[16px] font-semibold text-gray-900 dark:text-white tabular-nums">{fmt(total)}</span>
      </div>

      {tried && problem && <Notice className="mt-3">{problem}</Notice>}
      {error && <Notice variant="error" className="mt-3">{error}</Notice>}
      <div className="flex gap-2 mt-4">
        <Button onClick={onClose} variant="secondary" className="flex-1" disabled={saving}>Cancelar</Button>
        <Button onClick={handleCreate} disabled={saving} className="flex-1">{saving ? 'Guardando...' : 'Crear orden'}</Button>
      </div>
    </Modal>
  )
}

export default function Purchases() {
  const { user }                      = useAuth()
  // ?orden=ID abre una compra; ?nueva=Proveedor crea una; ?sugerido=1; ?estado=
  const [params, setParams]           = useSearchParams()
  const [data, setData]               = useState(null) // { purchases, products, suppliers }
  const [loadError, setLoadError]     = useState(false)
  const [search, setSearch]           = useState('')
  const [order, setOrder]             = useState(() => (params.has('nueva') ? emptyOrder(params.get('nueva')) : null))
  const [showReorder, setShowReorder] = useState(() => params.has('sugerido'))
  const [showImport, setShowImport]   = useState(false)
  const [receiving, setReceiving]     = useState(null)
  const [received, setReceived]       = useState(null) // para ofrecer sus etiquetas
  const [labels, setLabels]           = useState(null)
  const [targetMargin, setTargetMargin] = useState(DEFAULT_TARGET_MARGIN)

  const load = async () => {
    try {
      const [purchases, products, suppliers] = await Promise.all([getPurchases(), getProducts(), getSuppliers()])
      setData({ purchases, products, suppliers })
      setLoadError(false)
    } catch (err) {
      console.error(err)
      setLoadError(true)
    }
  }

  useEffect(() => {
    load()
    getSettings().then((cfg) => setTargetMargin(cfg.targetMargin ?? DEFAULT_TARGET_MARGIN)).catch(console.error)
  }, [])

  const setParam = (key, value) =>
    setParams((prev) => { value ? prev.set(key, value) : prev.delete(key); return prev }, { replace: true })
  const closeOrder = () => { setOrder(null); setParam('nueva', '') }

  if (loadError && !data) return <Notice variant="error">No se pudieron cargar las compras. Revisa la conexión y recarga la página.</Notice>
  if (!data) return <Spinner className="h-64" />

  const { purchases, products } = data
  const supplierOptions = supplierNames(data.suppliers)
  const status   = params.get('estado') || 'todas'
  const open     = purchases.filter(isOpenPurchase)
  const detail   = purchases.find((p) => p.id === params.get('orden'))
  const filtered = purchases.filter((p) =>
    (status === 'todas' || (status === 'abiertas' ? isOpenPurchase(p) : p.status === status)) &&
    matchesSearch(search, p.supplier, p.notes, ...(p.items || []).map((i) => i.name)))

  const saveMargin = (value) => {
    const margin = Math.min(95, Math.max(0, Number(value) || 0))
    setTargetMargin(margin)
    saveSettings({ targetMargin: margin }).catch(console.error)
  }

  const afterReceive = async (result) => {
    setReceiving(null); setShowImport(false)
    await load()
    if (result) setReceived(result.received)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">Compras</h1>
          <p className="text-xs text-gray-400 dark:text-white/30 mt-0.5">{plural(purchases.length, 'orden registrada', 'órdenes registradas')}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button onClick={() => setShowReorder(true)} variant="secondary">Pedido sugerido</Button>
          <Button onClick={() => setShowImport(true)} variant="secondary">Importar PDF</Button>
          <Button onClick={() => setOrder(emptyOrder())}>+ Nueva orden</Button>
        </div>
      </div>

      {received && (
        <Notice variant="ok" className="flex items-center justify-between gap-3 flex-wrap">
          <span>Mercadería recibida: stock actualizado en {plural(received.length, 'producto')}.</span>
          <span className="flex gap-3 font-medium">
            <button onClick={() => {
              const qty = {}
              received.forEach((r) => { qty[r.productId] = Math.min(99, (qty[r.productId] || 0) + r.units) })
              setLabels(qty)
            }} className="underline">Imprimir etiquetas</button>
            <button onClick={() => setReceived(null)} aria-label="Cerrar aviso">×</button>
          </span>
        </Notice>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Stat label="Total comprado" value={fmt(purchasesTotal(purchases))} hint="sin canceladas" gradient="linear-gradient(135deg,#1e1b4b,#312e81)" />
        <Stat label="Por recibir" value={open.length} hint={open.length > 0 ? fmt(purchasesTotal(open)) : ''} gradient="linear-gradient(135deg,#451a03,#78350f)" />
        <Stat label="Recibidas" value={purchases.filter((p) => p.status === 'recibido').length} gradient="linear-gradient(135deg,#064e3b,#065f46)" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar proveedor, producto o nota..."
          className={`${inputCls} h-10 w-full sm:w-72`} />
        <Chips value={status} onChange={(k) => setParam('estado', k === 'todas' ? '' : k)} options={[
          { key: 'todas', label: 'Todas' }, { key: 'abiertas', label: `Por recibir (${open.length})` },
          { key: 'recibido', label: 'Recibidas' }, { key: 'cancelado', label: 'Canceladas' },
        ]} />
        <label className="sm:ml-auto flex items-center gap-2 text-[12px] text-gray-500 dark:text-white/40">
          Margen para sugerir precios
          <input type="number" min="0" max="95" key={targetMargin} defaultValue={targetMargin}
            onBlur={(e) => Number(e.target.value) !== targetMargin && saveMargin(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} className={`${inputCls} w-16 text-center`} />%
        </label>
      </div>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-black/[0.07] dark:border-white/[0.07]">
                {['Proveedor', 'Productos', 'Total', 'Estado', 'Fecha', ''].map((h) => (
                  <th key={h} className="text-left text-[11px] uppercase tracking-wide text-gray-400 dark:text-white/30 px-4 py-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="text-center text-sm text-gray-400 dark:text-white/25 py-12">
                  {purchases.length === 0 ? 'Sin órdenes. Crea la primera.' : 'Ninguna orden coincide con la búsqueda'}
                </td></tr>
              )}
              {filtered.map((p) => {
                const newItems = p.items?.filter((i) => i.isNew)?.length || 0
                return (
                  <tr key={p.id} onClick={() => setParam('orden', p.id)}
                    className="border-b border-black/[0.04] dark:border-white/[0.04] hover:bg-black/[0.02] dark:hover:bg-white/[0.02] cursor-pointer">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[13px] text-gray-900 dark:text-white">{p.supplier}</p>
                      {p.notes && <p className="text-[11px] text-gray-400 dark:text-white/30 mt-0.5 truncate max-w-[200px]">{p.notes}</p>}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-500 dark:text-white/45">
                      {p.items?.length || 0}{newItems > 0 && ` (${plural(newItems, 'nuevo')})`}
                    </td>
                    <td className="px-4 py-3 text-[13px] font-medium text-gray-900 dark:text-white tabular-nums">{fmt(p.total || 0)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={PURCHASE_STATUS[p.status]?.variant || 'default'}>{PURCHASE_STATUS[p.status]?.label || p.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-400 dark:text-white/30">{fmtDate(p.createdAt)}</td>
                    <td className="px-4 py-3">
                      {isOpenPurchase(p) && p.items?.length > 0 && (
                        <button onClick={(e) => { e.stopPropagation(); setReceiving(p) }}
                          className="text-[11px] font-medium text-indigo-500 dark:text-indigo-400 hover:text-indigo-600">Recibir</button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {order && (
        <OrderForm initial={order} products={products} supplierOptions={supplierOptions} targetMargin={targetMargin}
          userId={user.uid} onClose={closeOrder} onCreated={async () => { closeOrder(); await load() }} />
      )}

      {showReorder && !order && (
        <ReorderModal products={products} purchases={purchases}
          onCreate={(supplier, list) => {
            setOrder({ ...emptyOrder(supplier), notes: 'Pedido sugerido', items: list.map((s) => itemFromProduct(s.product, s.units)) })
            setShowReorder(false); setParam('sugerido', '')
          }}
          onClose={() => { setShowReorder(false); setParam('sugerido', '') }} />
      )}

      {receiving && (
        <ReceiveModal purchase={receiving} products={products} targetMargin={targetMargin} userId={user.uid}
          onClose={() => setReceiving(null)} onReceived={afterReceive} />
      )}

      {showImport && (
        <ImportPedidoModal products={products} supplierOptions={supplierOptions} targetMargin={targetMargin}
          onClose={() => setShowImport(false)} onImported={afterReceive} />
      )}

      {detail && (
        <PurchaseDetailModal key={detail.id} purchase={detail} supplierOptions={supplierOptions}
          onReceive={(p) => { setParam('orden', ''); setReceiving(p) }}
          onClose={() => setParam('orden', '')}
          onSaved={async (opts) => {
            await load()
            // Si hubo recálculo de inventario, el modal se queda abierto
            // mostrando el resumen; si no, se cierra.
            if (!opts?.keepOpen) setParam('orden', '')
          }} />
      )}

      {labels && <BarcodeLabelsModal products={products} initialQty={labels} onClose={async () => { setLabels(null); await load() }} />}
    </div>
  )
}
