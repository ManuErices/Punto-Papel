import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { createPurchase, getPurchases } from '../firebase/purchases'
import { getProducts } from '../firebase/products'
import { getSuppliers, supplierNames } from '../firebase/suppliers'
import { getSettings, saveSettings } from '../firebase/settings'
import { useAuth } from '../context/AuthContext'
import { Button, Badge, Modal, Notice, Spinner, Chips, Field, inputCls } from '../components/ui'
import { Page, Panel, Kpi, KpiGrid, DataTable } from '../components/ui/panels'
import { ColumnChart, BarList } from '../components/charts'
import { emptyItem, ItemRow, itemFromProduct, orderProblem, toPurchaseItems } from './PurchaseItemRow'
import { prorateShipping } from '../lib/proration'
import { fmt, fmtDate, fmtShort, plural } from '../lib/format'
import { purchasesByMonth, purchasesBySupplier, lastYearOf } from '../lib/analysis'
import { linkSuppliers, supplierPath } from '../lib/supplierLinks'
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
  const navigate                      = useNavigate()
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
  const supplierOptions = supplierNames(linkSuppliers(data.suppliers, purchases))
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

  const months    = purchasesByMonth(purchases)
  const year      = lastYearOf(purchases)
  const yearTotal = purchasesTotal(year)
  const bySupplier = purchasesBySupplier(year)
  const [lastMonth, thisMonth] = months.slice(-2).map((m) => m.values[0])

  return (
    <Page title="Compras" subtitle={plural(purchases.length, 'orden registrada', 'órdenes registradas')}
      actions={<>
        <Button onClick={() => setShowReorder(true)} variant="secondary">Pedido sugerido</Button>
        <Button onClick={() => setShowImport(true)} variant="secondary">Importar PDF</Button>
        <Button onClick={() => setOrder(emptyOrder())}>+ Nueva orden</Button>
      </>}>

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

      <KpiGrid>
        <Kpi icon="calendar" label="Comprado este mes" value={fmt(thisMonth)} hint={`mes pasado completo: ${fmt(lastMonth)}`} />
        <Kpi icon="money" label="Últimos 12 meses" value={fmt(yearTotal)} hint="sin canceladas" />
        <Kpi icon="truck" label="Por recibir" value={open.length} hint={open.length > 0 ? `${fmt(purchasesTotal(open))} en pedidos` : 'nada pendiente'}
          onClick={open.length > 0 ? () => setParam('estado', 'abiertas') : undefined} />
        <Kpi icon="star" label="Proveedor principal" value={bySupplier[0]?.label || '—'} hint={bySupplier[0] ? `${Math.round((bySupplier[0].value / yearTotal) * 100)}% de lo comprado en 12 meses` : ''} />
      </KpiGrid>

      {year.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Panel title="Compras por mes" subtitle="Últimos 12 meses" className="lg:col-span-2">
            <ColumnChart label="Compras por mes" format={fmt} formatAxis={fmtShort} points={months} series={[{ name: 'Comprado', color: 'var(--chart-1)' }]} />
          </Panel>
          <Panel title="A quién le compras más" subtitle="Toca uno para ver su ficha y sus compras">
            <BarList format={fmt} onPick={(x) => navigate(supplierPath(x.label))} items={bySupplier.slice(0, 5).map((x) => ({ ...x, detail: `${Math.round((x.value / yearTotal) * 100)}%` }))} />
          </Panel>
        </div>
      )}

      <Panel flush title="Órdenes"
        action={
          <label className="flex items-center gap-2 text-[12px] text-gray-500 dark:text-white/50">
            Margen para sugerir precios
            <input type="number" min="0" max="95" key={targetMargin} defaultValue={targetMargin}
              onBlur={(e) => Number(e.target.value) !== targetMargin && saveMargin(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} className={`${inputCls} w-16 text-center`} />%
          </label>
        }>
        <div className="flex flex-wrap items-center gap-2 px-4 md:px-5 pb-4">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar proveedor, producto o nota..." aria-label="Buscar"
            className={`${inputCls} w-full sm:w-72`} />
          <Chips value={status} onChange={(k) => setParam('estado', k === 'todas' ? '' : k)} options={[
            { key: 'todas', label: 'Todas' }, { key: 'abiertas', label: `Por recibir (${open.length})` },
            { key: 'recibido', label: 'Recibidas' }, { key: 'cancelado', label: 'Canceladas' },
          ]} />
          {(search || status !== 'todas') && (
            <span className="text-[12px] text-gray-500 dark:text-white/50">{plural(filtered.length, 'orden', 'órdenes')} · {fmt(purchasesTotal(filtered))}</span>
          )}
        </div>
        <DataTable key={status} rows={filtered} onRow={(p) => setParam('orden', p.id)} initialSort={{ key: 'date', desc: true }}
          empty={purchases.length === 0 ? 'Sin órdenes. Crea la primera.' : 'Ninguna orden coincide con la búsqueda'} columns={[
            { key: 'supplier', label: 'Proveedor', sort: (p) => p.supplier || '', render: (p) => (
              <div className="max-w-[130px] sm:max-w-[240px]">
                <p className="font-medium text-gray-900 dark:text-white truncate">{p.supplier}</p>
                <p className="sm:hidden text-[11px] text-gray-500 dark:text-white/50">{fmtDate(p.createdAt)}</p>
                {p.notes && <p className="text-[11px] text-gray-500 dark:text-white/50 truncate" title={p.notes}>{p.notes}</p>}
              </div>
            ) },
            { key: 'date', label: 'Fecha', wide: true, sort: (p) => p.createdAt?.toMillis?.() || null, render: (p) => <span className="whitespace-nowrap">{fmtDate(p.createdAt)}</span> },
            { key: 'items', label: 'Productos', num: true, wide: true, sort: (p) => p.items?.length || 0, render: (p) => {
              const isNew = p.items?.filter((i) => i.isNew)?.length || 0
              return `${p.items?.length || 0}${isNew > 0 ? ` (${plural(isNew, 'nuevo')})` : ''}`
            } },
            { key: 'total', label: 'Total', num: true, sort: (p) => p.total || 0, render: (p) => <span className="font-medium text-gray-900 dark:text-white">{fmt(p.total || 0)}</span> },
            { key: 'status', label: 'Estado', sort: (p) => PURCHASE_STATUS[p.status]?.label || p.status, render: (p) => (
              <Badge variant={PURCHASE_STATUS[p.status]?.variant || 'default'}>{PURCHASE_STATUS[p.status]?.label || p.status}</Badge>
            ) },
            { key: 'receive', label: '', wide: true, render: (p) => isOpenPurchase(p) && p.items?.length > 0 && (
              <button onClick={(e) => { e.stopPropagation(); setReceiving(p) }} className="text-[12px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline">Recibir</button>
            ) },
          ]} />
      </Panel>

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
          onSupplier={() => navigate(supplierPath(detail.supplier))}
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
    </Page>
  )
}
