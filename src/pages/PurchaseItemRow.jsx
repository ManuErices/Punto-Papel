// Componente compartido: fila de ítem de una orden de compra.
// Usado por Purchases.jsx (orden manual) e ImportPedidoModal.jsx (importar PDF),
// para no duplicar esta UI en dos lugares.

import ProductPicker from '../components/ProductPicker'
import { fmt } from '../lib/format'
import { suggestPrice } from '../lib/pricing'

export const CATEGORIES = [
  'Fotocopias', 'Impresión', 'Cuadernos', 'Lápices y escritura',
  'Archivadores', 'Papelería', 'Artículos de oficina', 'Servicios', 'Otros',
]

// Un ítem vacío para el formulario
export const emptyItem = () => ({
  _key:       Math.random().toString(36).slice(2), // key local para React
  mode:       'existing', // 'existing' | 'new'
  productId:  '',
  name:       '',
  qty:        1,
  packSize:   1, // unidades por paquete/caja — 1 = se compra y vende igual
  unitCost:   0,
  baseUnitCost: 0, // costo antes de prorratear el envío (ver prorateShipping)
  costNeto:   0,
  salePrice:  0,
  category:   '',
  barcode:    '',
  minStock:   5,
  subtotal:   0,
})

// Datos que se heredan de un producto del inventario. El producto guarda el
// costo por UNIDAD, pero la orden se escribe por paquete.
const fromProduct = (prod) => {
  const packSize = prod.unitsPerPackage > 0 ? prod.unitsPerPackage : 1
  const cost     = (prod.cost || 0) * packSize
  return {
    mode: 'existing', productId: prod.id, name: prod.name, packSize,
    unitCost: cost, baseUnitCost: cost,
    costNeto:  prod.costNeto ? prod.costNeto * packSize : Math.round(cost / 1.19),
    salePrice: prod.price || 0,
    category:  prod.category || '',
  }
}

// Ítem para pedir `units` unidades de un producto, en paquetes completos
export const itemFromProduct = (prod, units) => {
  const base = { ...emptyItem(), ...fromProduct(prod) }
  const qty  = Math.ceil(units / base.packSize)
  return { ...base, qty, subtotal: qty * base.unitCost }
}

// Primer problema que impide guardar la orden, en palabras (o '' si está bien)
export function orderProblem(supplier, items) {
  if (!String(supplier || '').trim()) return 'Falta elegir el proveedor.'
  if (items.length === 0) return 'Agrega al menos un producto.'
  for (const [i, item] of items.entries()) {
    const label = item.name || `el producto ${i + 1}`
    if (item.mode === 'existing' && !item.productId) return `Falta elegir ${label}.`
    if (!item.name?.trim()) return `Falta el nombre de ${label}.`
    if (!(Number(item.qty) > 0)) return `Falta la cantidad de ${label}.`
  }
  return ''
}

// Lo que se guarda de cada fila en la compra
export const toPurchaseItems = (items) => items.map((i) => ({
  productId: i.productId || null,
  name:      i.name,
  qty:       Number(i.qty),
  packSize:  Number(i.packSize) || 1,
  unitCost:  Number(i.unitCost),
  baseUnitCost: Number(i.baseUnitCost) || Number(i.unitCost),
  costNeto:  Number(i.costNeto) || 0,
  salePrice: Number(i.salePrice),
  category:  i.category,
  barcode:   i.barcode,
  minStock:  Number(i.minStock) || 5,
  subtotal:  i.subtotal,
  isNew:     i.mode === 'new',
}))

// El prorrateo de envío vive en lib/proration.js porque lo usa también la capa
// de datos (firebase/purchases.js, al recalcular una compra ya guardada).
// Se reexporta desde aquí para no romper los imports existentes.
export { prorateShipping } from '../lib/proration'

export function ItemRow({ item, products, targetMargin, onChange, onRemove }) {
  const update = (field, value) => {
    const updated = { ...item, [field]: value }

    // Al pasar a "producto nuevo" se suelta el producto que estaba vinculado:
    // si no, al recibir la orden el stock se sumaría a ese producto
    if (field === 'mode' && value === 'new') {
      updated.productId   = ''
      updated.matchedAuto = false
    }

    // Si cambia el producto existente, rellena los datos
    if (field === 'productId') {
      const prod = products.find((p) => p.id === value)
      if (prod) Object.assign(updated, fromProduct(prod))
      else updated.name = ''
    }

    // Al cambiar el costo con IVA a mano, ese pasa a ser el nuevo costo base
    // (si más tarde se prorratea envío, se suma sobre este valor)
    if (field === 'unitCost') {
      updated.baseUnitCost = Number(value || 0)
      updated.costNeto     = Math.round(Number(value || 0) / 1.19)
    }

    // Recalcular subtotal
    updated.subtotal = Number(updated.qty || 0) * Number(updated.unitCost || 0)
    onChange(updated)
  }

  const inputCls = 'h-8 rounded-lg px-2 text-[12px] bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25 focus:outline-none focus:ring-1 focus:ring-indigo-500/30 w-full'

  return (
    <div className="flex flex-col gap-2 p-3 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/[0.05]">

      {/* Toggle modo */}
      <div className="flex items-center gap-2">
        <div className="flex gap-1 p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]">
          {[
            { key: 'existing', label: 'Producto existente' },
            { key: 'new',      label: 'Producto nuevo' },
          ].map((m) => (
            <button key={m.key} onClick={() => update('mode', m.key)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                item.mode === m.key
                  ? 'text-white'
                  : 'text-gray-500 dark:text-white/40 hover:text-gray-700 dark:hover:text-white/60'
              }`}
              style={item.mode === m.key ? { background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' } : {}}>
              {m.label}
            </button>
          ))}
        </div>
        {item.matchedAuto && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-500 dark:text-emerald-400">
            auto
          </span>
        )}
        <button onClick={onRemove}
          className="ml-auto w-6 h-6 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 flex items-center justify-center text-sm transition-colors">
          ×
        </button>
      </div>

      {/* Selección de producto existente */}
      {item.mode === 'existing' && (
        <ProductPicker products={products} value={item.productId} onChange={(id) => update('productId', id)} />
      )}

      {/* Campos para producto nuevo */}
      {item.mode === 'new' && (
        <div className="grid grid-cols-2 gap-2">
          <input type="text" placeholder="Nombre del producto *" value={item.name}
            onChange={(e) => update('name', e.target.value)} className={inputCls} />
          <input type="text" placeholder="Código de barras (opcional)" value={item.barcode}
            onChange={(e) => update('barcode', e.target.value)} className={inputCls} />
          <select value={item.category} onChange={(e) => update('category', e.target.value)} className={inputCls}>
            <option value="">Categoría...</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input type="number" placeholder="Stock mínimo" value={item.minStock}
            onChange={(e) => update('minStock', Number(e.target.value))} className={inputCls} />
        </div>
      )}

      {/* Campos comunes: cantidad, empaque, costo y precio de venta */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] text-gray-400 dark:text-white/30 uppercase tracking-wide">Cantidad *</label>
          <input type="number" min="1" value={item.qty}
            onChange={(e) => update('qty', Number(e.target.value))} className={inputCls} />
        </div>
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] text-gray-400 dark:text-white/30 uppercase tracking-wide">Unid. x paquete</label>
          <input type="number" min="1" value={item.packSize}
            onChange={(e) => update('packSize', Math.max(1, Number(e.target.value) || 1))} className={inputCls} />
        </div>
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] text-gray-400 dark:text-white/30 uppercase tracking-wide">
            {item.packSize > 1 ? 'Costo c/IVA (x paquete)' : 'Costo c/IVA'}
          </label>
          <input type="number" min="0" value={item.unitCost}
            onChange={(e) => update('unitCost', Number(e.target.value))} placeholder="0" className={inputCls} />
        </div>
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] text-gray-400 dark:text-white/30 uppercase tracking-wide">Costo neto</label>
          <input type="number" min="0" value={item.costNeto}
            onChange={(e) => update('costNeto', Number(e.target.value))} placeholder="0" className={inputCls} />
        </div>
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] text-gray-400 dark:text-white/30 uppercase tracking-wide">
            {item.mode === 'new' ? 'Precio venta *' : 'Precio venta'}
          </label>
          <input type="number" min="0" value={item.salePrice}
            onChange={(e) => update('salePrice', Number(e.target.value))} placeholder="0" className={inputCls} />
        </div>
      </div>

      {item.packSize > 1 && item.qty > 0 && (
        <p className="text-[11px] text-indigo-500 dark:text-indigo-400 bg-indigo-500/[0.07] rounded-lg px-2 py-1.5">
          Se sumarán {item.qty * item.packSize} unidades al stock ({item.qty} paquete{item.qty !== 1 ? 's' : ''} × {item.packSize}) — costo por unidad: {fmt(Math.round(item.unitCost / item.packSize))} c/IVA
          {item.costNeto > 0 ? ` · ${fmt(Math.round(item.costNeto / item.packSize))} neto` : ''}
        </p>
      )}

      {(() => {
        const suggested = suggestPrice(item.unitCost / (item.packSize || 1), targetMargin)
        return suggested > 0 && suggested !== item.salePrice && (
          <button type="button" onClick={() => update('salePrice', suggested)}
            className="self-end text-[11px] font-medium text-indigo-500 dark:text-indigo-400 hover:text-indigo-600">
            Usar precio sugerido {fmt(suggested)} ({targetMargin}% de margen)
          </button>
        )
      })()}

      {/* Subtotal */}
      {item.subtotal > 0 && (
        <div className="flex justify-between items-center text-[11px]">
          <span className="text-gray-400 dark:text-white/30">Subtotal compra</span>
          <span className="font-medium text-gray-700 dark:text-white/60 tabular-nums">{fmt(item.subtotal)}</span>
        </div>
      )}

      {item.baseUnitCost > 0 && item.unitCost !== item.baseUnitCost && (
        <p className="text-[10px] text-gray-400 dark:text-white/25">
          Incluye {fmt((item.unitCost - item.baseUnitCost) * item.qty)} de envío prorrateado
        </p>
      )}

      {/* Advertencia si producto nuevo sin precio de venta */}
      {item.mode === 'new' && item.name && !item.salePrice && (
        <p className="text-[11px] text-amber-500 dark:text-amber-400 bg-amber-500/10 rounded-lg px-2 py-1.5">
          ⚠ Ingresa el precio de venta para que el producto quede listo en el POS
        </p>
      )}
    </div>
  )
}
