import {
  collection, doc, updateDoc, deleteDoc,
  getDocs, query, where, orderBy, onSnapshot,
  serverTimestamp, runTransaction,
} from 'firebase/firestore'
import { db } from './config'
import { logMove } from './stockMoves'

const COL = 'products'

export const isLowStock = (p) => p.unit !== 'servicio' && (p.stock || 0) <= (p.minStock ?? 5)

export const subscribeProducts = (cb, onError) =>
  onSnapshot(
    query(collection(db, COL), orderBy('name')),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  )

export const getProducts = async () => {
  const snap = await getDocs(query(collection(db, COL), orderBy('name')))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export const getProductByBarcode = async (barcode) => {
  const snap = await getDocs(
    query(collection(db, COL), where('barcode', '==', barcode))
  )
  if (snap.empty) return null
  const d = snap.docs[0]
  return { id: d.id, ...d.data() }
}

export const addProduct = (data, userId) =>
  runTransaction(db, async (tx) => {
    const ref = doc(collection(db, COL))
    tx.set(ref, { ...data, createdAt: serverTimestamp() })
    if (data.stock) logMove(tx, ref.id, { type: 'alta', delta: data.stock, after: data.stock, userId })
    return ref.id
  })

// Para datos que no son stock. El stock se cambia con adjustStock, que deja
// registro en el historial.
export const updateProduct = (id, data) =>
  updateDoc(doc(db, COL, id), data)

export const deleteProduct = (id) =>
  deleteDoc(doc(db, COL, id))

// Deja el stock en `newStock` y registra el movimiento con su motivo.
// `data` permite guardar otros campos del producto en la misma operación.
export const adjustStock = (id, newStock, { reason, userId, data = {} }) =>
  runTransaction(db, async (tx) => {
    const ref  = doc(db, COL, id)
    const snap = await tx.get(ref)
    if (!snap.exists()) throw new Error('El producto ya no existe')
    const delta = newStock - (snap.data().stock || 0)
    tx.update(ref, { ...data, stock: newStock })
    if (delta !== 0) logMove(tx, id, { type: 'ajuste', delta, after: newStock, reason, userId })
  })

// Aplica un inventariado completo. Cada conteo trae el stock que había al
// empezar a contar ese producto (`base`): se aplica la DIFERENCIA sobre el
// stock actual, para no perder las ventas hechas mientras se contaba.
const STOCKTAKE_BATCH = 100
export const applyStockTake = async (counts, { reason, userId }) => {
  for (let i = 0; i < counts.length; i += STOCKTAKE_BATCH) {
    const chunk = counts.slice(i, i + STOCKTAKE_BATCH)
    await runTransaction(db, async (tx) => {
      const refs  = chunk.map((c) => doc(db, COL, c.id))
      const snaps = await Promise.all(refs.map((r) => tx.get(r)))
      chunk.forEach((c, idx) => {
        if (!snaps[idx].exists()) return
        const delta = c.counted - c.base
        if (delta === 0) return
        const after = Math.max(0, (snaps[idx].data().stock || 0) + delta)
        tx.update(refs[idx], { stock: after })
        logMove(tx, c.id, { type: 'inventario', delta, after, reason, userId })
      })
    })
  }
}

// Firestore no permite comparar dos campos del mismo documento en una query,
// así que traemos todos los productos y filtramos en el cliente usando el
// minStock individual de cada uno.
export const getLowStockProducts = async () => (await getProducts()).filter(isLowStock)
