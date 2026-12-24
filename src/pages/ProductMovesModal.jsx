import { useState, useEffect } from 'react'
import { getProductMoves, MOVE_LABELS } from '../firebase/stockMoves'
import { Modal, Notice, Spinner } from '../components/ui'
import { fmtDate, fmtTime } from '../lib/format'

export default function ProductMovesModal({ product, onClose }) {
  const [moves, setMoves] = useState(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    getProductMoves(product.id).then(setMoves).catch((err) => { console.error(err); setError(true) })
  }, [product.id])

  return (
    <Modal title="Historial de stock" subtitle={`${product.name} · stock actual: ${product.stock}`} onClose={onClose}>
      {error ? <Notice variant="error">No se pudo cargar el historial. Intenta de nuevo.</Notice>
        : !moves ? <Spinner />
        : moves.length === 0 ? (
          <p className="text-[13px] text-gray-400 dark:text-white/30 text-center py-8">
            Sin movimientos todavía. Se registran desde esta actualización en adelante.
          </p>
        ) : (
          <div className="max-h-[55vh] overflow-y-auto">
            {moves.map((m) => (
              <div key={m.id} className="flex items-start justify-between gap-3 py-2 border-b border-black/[0.05] dark:border-white/[0.05] last:border-none">
                <div className="min-w-0">
                  <p className="text-[13px] text-gray-900 dark:text-white">{MOVE_LABELS[m.type] || m.type}</p>
                  <p className="text-[11px] text-gray-400 dark:text-white/30">
                    {fmtDate(m.createdAt)} {fmtTime(m.createdAt)}{m.reason ? ` · ${m.reason}` : ''}
                  </p>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p className={`text-[13px] font-semibold ${m.delta > 0 ? 'text-emerald-500' : 'text-red-500'}`}>{m.delta > 0 ? '+' : ''}{m.delta}</p>
                  <p className="text-[11px] text-gray-400 dark:text-white/30">queda {m.after}</p>
                </div>
              </div>
            ))}
          </div>
        )}
    </Modal>
  )
}
