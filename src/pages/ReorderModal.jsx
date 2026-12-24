import { useState, useEffect } from 'react'
import { getSalesByRange } from '../firebase/sales'
import { Modal, Button, Notice, Spinner } from '../components/ui'
import { fmt, plural } from '../lib/format'
import { suggestReorder, countSold } from '../lib/reorder'

const DAYS = 30
const NONE = 'Sin proveedor conocido'

// Pedido sugerido, agrupado por el proveedor al que se le compró por última vez
export default function ReorderModal({ products, purchases, onCreate, onClose }) {
  const [groups, setGroups]   = useState(null)
  const [skipped, setSkipped] = useState(new Set())
  const [error, setError]     = useState(false)

  useEffect(() => {
    const from = new Date(); from.setDate(from.getDate() - DAYS + 1); from.setHours(0, 0, 0, 0)
    getSalesByRange(from, new Date()).then((sales) => {
      const map = new Map()
      for (const s of suggestReorder({ products, purchases, sold: countSold(sales), days: DAYS })) {
        const key = s.supplier || NONE
        map.set(key, [...(map.get(key) || []), s])
      }
      setGroups([...map.entries()])
    }).catch((err) => { console.error(err); setError(true) })
  }, [])

  const toggle = (id) => setSkipped((prev) => {
    const next = new Set(prev)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })

  return (
    <Modal title="Pedido sugerido" size="max-w-2xl" onClose={onClose}
      subtitle="Productos con stock bajo o que se acaban en menos de 2 semanas, para cubrir un mes de ventas">
      {error ? <Notice variant="error">No se pudieron leer las ventas. Intenta de nuevo.</Notice>
        : !groups ? <Spinner />
        : groups.length === 0 ? <Notice variant="ok">No hace falta reponer nada por ahora.</Notice>
        : (
          <div className="flex flex-col gap-5 max-h-[65vh] overflow-y-auto pr-1">
            {groups.map(([supplier, list]) => {
              const chosen = list.filter((s) => !skipped.has(s.product.id))
              return (
                <div key={supplier}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h3 className="text-[13px] font-semibold text-gray-900 dark:text-white">{supplier}</h3>
                    <Button disabled={chosen.length === 0} onClick={() => onCreate(supplier === NONE ? '' : supplier, chosen)}>
                      Crear orden ({chosen.length})
                    </Button>
                  </div>
                  {list.map((s) => (
                    <label key={s.product.id} className="flex items-center gap-3 py-1.5 border-b border-black/[0.05] dark:border-white/[0.05] text-[12px] cursor-pointer">
                      <input type="checkbox" checked={!skipped.has(s.product.id)} onChange={() => toggle(s.product.id)} />
                      <span className="flex-1 min-w-0 text-gray-800 dark:text-white/80">
                        {s.product.name}
                        <span className="block text-[11px] text-gray-400 dark:text-white/30">
                          Quedan {s.product.stock}{s.daysLeft !== null ? ` · alcanza para ${plural(s.daysLeft, 'día')}` : ' · sin ventas en 30 días'}
                        </span>
                      </span>
                      <span className="text-right tabular-nums shrink-0 text-gray-700 dark:text-white/70">
                        pedir <b>{s.units}</b>
                        {s.product.cost > 0 && <span className="block text-[11px] text-gray-400 dark:text-white/30">{fmt(s.units * s.product.cost)}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              )
            })}
          </div>
        )}
    </Modal>
  )
}
