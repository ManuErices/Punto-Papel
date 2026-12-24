import { collection, doc, getDocs, query, orderBy, limit, serverTimestamp } from 'firebase/firestore'
import { db } from './config'

// Historial de stock de cada producto: products/{id}/moves
export const MOVE_LABELS = {
  venta:      'Venta',
  anulacion:  'Venta anulada',
  compra:     'Compra recibida',
  ajuste:     'Ajuste manual',
  inventario: 'Inventariado',
  alta:       'Producto creado',
}

const movesCol = (productId) => collection(db, 'products', productId, 'moves')

// Registra el movimiento dentro de la misma transacción que cambia el stock,
// así el historial nunca queda distinto del stock real
export const logMove = (tx, productId, { type, delta, after, reason = '', userId = null }) =>
  tx.set(doc(movesCol(productId)), { type, delta, after, reason, userId, createdAt: serverTimestamp() })

export const getProductMoves = async (productId, max = 50) => {
  const snap = await getDocs(query(movesCol(productId), orderBy('createdAt', 'desc'), limit(max)))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}
