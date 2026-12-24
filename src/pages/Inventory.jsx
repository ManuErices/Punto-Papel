import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { subscribeProducts, deleteProduct, isLowStock } from '../firebase/products'
import { getSettings } from '../firebase/settings'
import { useAuth } from '../context/AuthContext'
import { Card, Button, Badge, Modal, Notice, Spinner, Chips, inputCls } from '../components/ui'
import { fmt, plural } from '../lib/format'
import { matchesSearch } from '../lib/text'
import { marginOf, marginVariant, DEFAULT_TARGET_MARGIN, LOW_MARGIN } from '../lib/pricing'
import MarketPriceModal from './MarketPriceModal'
import BarcodeLabelsModal from './BarcodeLabelsModal'
import ProductForm, { UNITS } from './ProductForm'
import ProductMovesModal from './ProductMovesModal'
import StockTake from './StockTake'

const margin = (p) => marginOf(p.price, p.cost)

// `admin`: solo tiene sentido para quien ve los costos
const FILTERS = [
  { key: 'todos',      label: 'Todos',        test: () => true },
  { key: 'bajo',       label: 'Stock bajo',   test: isLowStock },
  { key: 'sin-precio', label: 'Sin precio',   test: (p) => !p.price },
  { key: 'sin-codigo', label: 'Sin código',   test: (p) => !String(p.barcode || '').trim() },
  { key: 'margen',     label: 'Margen bajo',  test: (p) => margin(p) !== null && margin(p) < LOW_MARGIN, admin: true },
]

const COLUMNS = [
  { key: 'name',   label: 'Producto', width: '32%', value: (p) => p.name },
  { key: 'unit',   label: 'Unidad',   width: '9%', value: (p) => p.unit || 'unidad' },
  { key: 'price',  label: 'Precio',   width: '12%', value: (p) => p.price || 0 },
  { key: 'cost',   label: 'Costo',    width: '11%', value: (p) => p.cost || 0, admin: true },
  { key: 'margin', label: 'Margen',   width: '9%',  value: (p) => margin(p) ?? -Infinity, admin: true },
  { key: 'stock',  label: 'Stock',    width: '10%', value: (p) => p.stock || 0 },
]

export default function Inventory() {
  const { user, isAdmin }           = useAuth()
  // Filtro y producto abierto van en la dirección: así el Dashboard y el
  // buscador general pueden traer directo a lo que corresponde
  const [params, setParams]         = useSearchParams()
  const [products, setProducts]     = useState(null)
  const [loadError, setLoadError]   = useState(false)
  const [search, setSearch]         = useState('')
  const [category, setCategory]     = useState('')
  const [sort, setSort]             = useState({ key: 'name', dir: 1 })
  const [creating, setCreating]     = useState(false)
  const [historyId, setHistoryId]   = useState(null)
  const [deleting, setDeleting]     = useState(null)
  const [stockTake, setStockTake]   = useState(false)
  const [showMarket, setShowMarket] = useState(false)
  const [showLabels, setShowLabels] = useState(false)
  const [message, setMessage]       = useState(null) // { variant, text }
  const [targetMargin, setTargetMargin] = useState(DEFAULT_TARGET_MARGIN)

  useEffect(() => subscribeProducts(setProducts, (err) => { console.error(err); setLoadError(true) }), [])
  useEffect(() => {
    getSettings().then((cfg) => setTargetMargin(cfg.targetMargin ?? DEFAULT_TARGET_MARGIN)).catch(console.error)
  }, [])

  const setParam = (key, value) =>
    setParams((prev) => { value ? prev.set(key, value) : prev.delete(key); return prev }, { replace: true })

  const flash = (text, variant = 'ok') => {
    setMessage({ text, variant })
    setTimeout(() => setMessage(null), 5000)
  }

  if (loadError) return <Notice variant="error">No se pudo cargar el inventario. Revisa la conexión y recarga la página.</Notice>
  if (!products) return <Spinner className="h-64" />

  if (stockTake) {
    return (
      <StockTake products={products} userId={user.uid} onClose={() => setStockTake(false)}
        onApplied={(n) => { setStockTake(false); flash(`Inventariado guardado: stock corregido en ${plural(n, 'producto')}`) }} />
    )
  }

  const filters    = FILTERS.filter((f) => isAdmin || !f.admin)
  const columns    = COLUMNS.filter((c) => isAdmin || !c.admin)
  const filter     = filters.find((f) => f.key === params.get('filtro')) || filters[0]
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))
  const editing    = isAdmin && products.find((p) => p.id === params.get('producto'))
  const viewed     = !isAdmin && params.get('producto')
  const history    = products.find((p) => p.id === historyId)

  const { value }  = COLUMNS.find((c) => c.key === sort.key)
  const filtered   = products
    .filter((p) => filter.test(p) && (!category || p.category === category) &&
      (!viewed || p.id === viewed) && matchesSearch(search, p.name, p.category, p.barcode))
    .sort((a, b) => {
      const [x, y] = [value(a), value(b)]
      return sort.dir * (typeof x === 'string' ? x.localeCompare(y, 'es') : x === y ? 0 : x < y ? -1 : 1)
    })

  const handleDelete = async () => {
    try {
      await deleteProduct(deleting.id)
      flash(`"${deleting.name}" eliminado`)
    } catch (err) {
      console.error(err)
      flash('No se pudo eliminar el producto. Intenta de nuevo.', 'error')
    }
    setDeleting(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">Inventario</h1>
          <p className="text-xs text-gray-400 dark:text-white/30 mt-0.5">
            {filtered.length === products.length ? plural(products.length, 'producto') : `${filtered.length} de ${plural(products.length, 'producto')}`}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isAdmin && <Button onClick={() => setShowLabels(true)} variant="secondary">Imprimir códigos</Button>}
          {isAdmin && <Button onClick={() => setShowMarket(true)} variant="secondary">Precios de mercado</Button>}
          <Button onClick={() => setStockTake(true)} variant="secondary">Hacer inventariado</Button>
          {isAdmin && <Button onClick={() => setCreating(true)}>+ Agregar producto</Button>}
        </div>
      </div>

      {message && <Notice variant={message.variant}>{message.text}</Notice>}

      <div className="flex flex-wrap items-center gap-2">
        <input type="text" placeholder="Buscar por nombre, categoría o código..."
          value={search} onChange={(e) => { setSearch(e.target.value); if (viewed) setParam('producto', '') }}
          className={`${inputCls} h-10 w-full sm:w-72`} />
        <select aria-label="Categoría" value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputCls} h-10`}>
          <option value="">Todas las categorías</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <Chips value={filter.key} onChange={(k) => { if (viewed) setParam('producto', ''); setParam('filtro', k === 'todos' ? '' : k) }}
          options={filters.map((f) => ({ key: f.key, label: f.key === 'todos' ? f.label : `${f.label} (${products.filter(f.test).length})` }))} />
      </div>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm" style={{ tableLayout: 'fixed' }}>
            <colgroup>
              {columns.map((c) => <col key={c.key} style={{ width: c.width }} />)}
              <col />
            </colgroup>
            <thead>
              <tr className="border-b border-black/[0.07] dark:border-white/[0.07]">
                {columns.map((c) => (
                  <th key={c.key} className="text-left px-4 py-3" aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                    <button onClick={() => setSort({ key: c.key, dir: sort.key === c.key ? -sort.dir : 1 })}
                      className="text-[11px] uppercase tracking-wide font-medium text-gray-400 dark:text-white/30 hover:text-gray-700 dark:hover:text-white/60">
                      {c.label}{sort.key === c.key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
                    </button>
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={columns.length + 1} className="text-center text-sm text-gray-400 dark:text-white/25 py-10">
                    {products.length > 0 ? 'Ningún producto coincide con la búsqueda y los filtros' : 'No hay productos. Agrega el primero.'}
                  </td>
                </tr>
              )}
              {filtered.map((p) => (
                <tr key={p.id} className="border-b border-black/[0.04] dark:border-white/[0.04] hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900 dark:text-white text-[13px] leading-snug break-words">{p.name}</p>
                    {p.barcode && <p className="text-[10px] text-gray-400 dark:text-white/25">{p.barcode}</p>}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-gray-500 dark:text-white/45">
                    {UNITS.find((u) => u.key === (p.unit || 'unidad'))?.label || p.unit}
                  </td>
                  <td className="px-4 py-3 text-[13px] font-medium text-gray-900 dark:text-white tabular-nums">
                    {p.price ? fmt(p.price) : <span className="text-red-500">Sin precio</span>}
                    {isAdmin && p.marketPrice > 0 && (
                      <p className="text-[10px] text-gray-400 dark:text-white/25 font-normal">mercado {fmt(p.marketPrice)}</p>
                    )}
                  </td>
                  {isAdmin && <td className="px-4 py-3 text-[12px] text-gray-500 dark:text-white/45 tabular-nums">{p.cost ? fmt(p.cost) : '—'}</td>}
                  {isAdmin && (
                    <td className="px-4 py-3">
                      {margin(p) !== null
                        ? <Badge variant={marginVariant(margin(p))}>{margin(p)}%</Badge>
                        : <span className="text-[11px] text-gray-300 dark:text-white/20">—</span>}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <Badge variant={!isLowStock(p) ? 'ok' : p.stock <= 2 ? 'danger' : 'low'}>{p.stock}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 justify-end text-[11px] flex-wrap">
                      <button onClick={() => setHistoryId(p.id)} className="text-gray-400 dark:text-white/30 hover:text-gray-700 dark:hover:text-white/70">Historial</button>
                      {isAdmin && <button onClick={() => setParam('producto', p.id)} className="text-indigo-500 dark:text-indigo-400">Editar</button>}
                      {isAdmin && <button onClick={() => setDeleting(p)} className="text-red-400 hover:text-red-500">Eliminar</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {history && <ProductMovesModal product={history} onClose={() => setHistoryId(null)} />}

      {deleting && (
        <Modal title="¿Eliminar este producto?" onClose={() => setDeleting(null)} size="max-w-sm">
          <p className="text-[13px] text-gray-600 dark:text-white/60">
            "{deleting.name}" se eliminará del inventario{deleting.stock > 0 ? ` junto con su stock de ${deleting.stock}` : ''}. Las ventas ya hechas se conservan.
          </p>
          <div className="flex gap-2 mt-4">
            <Button onClick={() => setDeleting(null)} variant="secondary" className="flex-1">Cancelar</Button>
            <Button onClick={handleDelete} className="flex-1">Eliminar</Button>
          </div>
        </Modal>
      )}

      {showLabels && <BarcodeLabelsModal products={products} onClose={() => setShowLabels(false)} />}

      {showMarket && (
        <MarketPriceModal products={products} onClose={() => setShowMarket(false)}
          onApplied={(n) => { setShowMarket(false); flash(`${plural(n, 'precio')} actualizado${n !== 1 ? 's' : ''}`) }} />
      )}

      {(creating || editing) && (
        <ProductForm key={editing?.id || 'nuevo'} product={editing || null} products={products}
          targetMargin={targetMargin} userId={user.uid}
          onClose={() => { setCreating(false); setParam('producto', '') }} />
      )}
    </div>
  )
}
