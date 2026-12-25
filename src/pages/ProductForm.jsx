import { useState } from 'react'
import { addProduct, updateProduct, adjustStock } from '../firebase/products'
import { Button, Input, Modal, Notice, Chips, Field, inputCls } from '../components/ui'
import { fmt } from '../lib/format'
import { marginOf, suggestPrice } from '../lib/pricing'

const CATEGORIES = [
  'Fotocopias', 'Impresión', 'Cuadernos', 'Lápices y escritura',
  'Archivadores', 'Papelería', 'Artículos de oficina', 'Servicios', 'Otros',
]

export const UNITS = [
  { key: 'unidad',   label: 'Unidad' },
  { key: 'hoja',     label: 'Hoja' },
  { key: 'resma',    label: 'Resma (500 hjs)' },
  { key: 'caja',     label: 'Caja' },
  { key: 'paquete',  label: 'Paquete' },
  { key: 'rollo',    label: 'Rollo' },
  { key: 'litro',    label: 'Litro' },
  { key: 'servicio', label: 'Servicio' },
]

const REASONS_DOWN = [
  'Merma / deterioro', 'Producto vencido', 'Error de conteo anterior',
  'Robo o pérdida', 'Muestra o regalo', 'Uso interno', 'Otro',
]
const REASONS_UP = ['Error de conteo anterior', 'Mercadería sin orden de compra', 'Devolución', 'Otro']

const toForm = (p) => ({
  name:     p?.name || '',
  barcode:  p?.barcode || '',
  price:    p ? String(p.price ?? '') : '',
  cost:     p?.cost ? String(p.cost) : '',
  stock:    p ? String(p.stock ?? 0) : '',
  minStock: String(p?.minStock ?? 5),
  category: p?.category || '',
  unit:     p?.unit || 'unidad',
})

export default function ProductForm({ product, products, targetMargin, userId, onClose }) {
  const [initial]           = useState(() => toForm(product))
  const [form, setForm]     = useState(initial)
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const set = (field) => (e) => {
    setForm({ ...form, [field]: e.target.value })
    setErrors((prev) => ({ ...prev, [field]: '', save: '' }))
  }

  const code       = form.barcode.trim()
  const sameCode   = code && products.find((p) => p.id !== product?.id && p.barcode === code)
  // Solo cuenta como cambio de stock si se tocó el campo: pudo haberse vendido
  // algo mientras el formulario estaba abierto
  const stockTouched = !!product && form.stock !== initial.stock
  const stockDown    = stockTouched && Number(form.stock) < Number(initial.stock)
  const margin       = marginOf(Number(form.price), Number(form.cost))
  const suggested    = suggestPrice(Number(form.cost), targetMargin)

  const handleSave = async () => {
    const errs = {}
    if (!form.name.trim()) errs.name = 'El nombre es obligatorio'
    if (!form.price) errs.price = 'El precio de venta es obligatorio'
    if (sameCode) errs.barcode = `Ese código ya lo usa "${sameCode.name}"`
    if (stockTouched && !reason) errs.reason = 'Indica por qué cambia el stock'
    if (Number(form.stock) < 0) errs.stock = 'El stock no puede ser negativo'
    setErrors(errs)
    if (Object.keys(errs).length > 0) return

    setSaving(true)
    const data = {
      name: form.name.trim(), barcode: code,
      price: Number(form.price), cost: Number(form.cost) || 0,
      minStock: form.minStock === '' ? 5 : Number(form.minStock),
      category: form.category, unit: form.unit,
    }
    // El neto se guarda aparte: si cambia el costo hay que recalcularlo
    if (form.cost !== initial.cost) data.costNeto = Math.round(data.cost / 1.19)
    try {
      if (!product) await addProduct({ ...data, stock: Number(form.stock) || 0 }, userId)
      else if (stockTouched) await adjustStock(product.id, Number(form.stock) || 0, { reason, userId, data })
      else await updateProduct(product.id, data)
      onClose()
    } catch (err) {
      console.error(err)
      setErrors({ save: 'No se pudo guardar. Verifica tu conexión a internet e intenta de nuevo.' })
      setSaving(false)
    }
  }

  return (
    <Modal title={product ? 'Editar producto' : 'Nuevo producto'} onClose={onClose}
      locked={saving || JSON.stringify(form) !== JSON.stringify(initial)}>
      <div className="flex flex-col gap-3">
        <Input label="Nombre *" value={form.name} onChange={set('name')}
          placeholder="Ej: Cuaderno universitario Torre" error={errors.name} />
        <Input label="Código de barras" value={form.barcode} onChange={set('barcode')}
          placeholder="Escanear o escribir" error={errors.barcode || (sameCode ? `Ese código ya lo usa "${sameCode.name}"` : '')} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Unidad de medida">
            <select value={form.unit} onChange={set('unit')} className={inputCls}>
              {UNITS.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}
            </select>
          </Field>
          <Field label="Categoría">
            <select value={form.category} onChange={set('category')} className={inputCls}>
              <option value="">Sin categoría</option>
              {[...new Set([...CATEGORIES, form.category].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Input label="Costo c/IVA" type="number" value={form.cost} onChange={set('cost')} placeholder="0" />
          <Input label="Precio venta *" type="number" value={form.price} onChange={set('price')} placeholder="0" error={errors.price} />
        </div>
        {suggested > 0 && (
          <div className="flex items-center justify-between text-[12px] text-gray-500 dark:text-white/40">
            <span>{margin === null ? 'Sin precio aún' : <>Margen: <b className={margin < 0 ? 'text-red-500' : ''}>{margin}%</b></>}</span>
            <button onClick={() => setForm({ ...form, price: String(suggested) })}
              className="font-medium text-indigo-500 dark:text-indigo-400">
              Usar sugerido {fmt(suggested)} ({targetMargin}%)
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Input label="Stock actual" type="number" value={form.stock} onChange={set('stock')} placeholder="0" error={errors.stock} />
          <Input label="Stock mínimo" type="number" value={form.minStock} onChange={set('minStock')} placeholder="5" />
        </div>
        {stockTouched && (
          <div>
            <p className="text-[12px] text-gray-600 dark:text-white/60 mb-1.5">
              ¿Por qué cambia el stock de {initial.stock} a {form.stock || 0}?
            </p>
            <Chips value={reason} onChange={(r) => { setReason(r); setErrors((prev) => ({ ...prev, reason: '' })) }}
              options={(stockDown ? REASONS_DOWN : REASONS_UP).map((r) => ({ key: r, label: r }))} />
            {errors.reason && <p className="text-[11px] text-red-500 mt-1">{errors.reason}</p>}
          </div>
        )}
      </div>
      {errors.save && <Notice variant="error" className="mt-3">{errors.save}</Notice>}
      <div className="flex gap-2 mt-4">
        <Button onClick={onClose} variant="secondary" className="flex-1" disabled={saving}>Cancelar</Button>
        <Button onClick={handleSave} disabled={saving} className="flex-1">{saving ? 'Guardando...' : 'Guardar'}</Button>
      </div>
    </Modal>
  )
}
