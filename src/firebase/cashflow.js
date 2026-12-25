import {
  collection, addDoc, getDocs, query,
  where, orderBy, limit, serverTimestamp, Timestamp,
} from 'firebase/firestore'
import { db } from './config'

const COL       = 'cashflow'

// Fecha local YYYY-MM-DD (toISOString usa UTC: en Chile, después de las ~20-21h daba el día siguiente)
export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const COL_CLOSE = 'cashCloses'

export const addCashEntry = ({ type, amount, concept, userId, saleId = null, paymentMethod = 'cash', category = null }) =>
  addDoc(collection(db, COL), {
    type, amount, concept, userId, paymentMethod,
    ...(category ? { category } : {}),
    ...(saleId ? { saleId } : {}),
    createdAt: serverTimestamp(),
  })

export const getCashflowToday = async () => {
  const start = new Date(); start.setHours(0, 0, 0, 0)
  const snap  = await getDocs(
    query(collection(db, COL),
      where('createdAt', '>=', Timestamp.fromDate(start)),
      orderBy('createdAt', 'desc')
    )
  )
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export const getCashflowByRange = async (from, to) => {
  const snap = await getDocs(
    query(collection(db, COL),
      where('createdAt', '>=', Timestamp.fromDate(from)),
      where('createdAt', '<=', Timestamp.fromDate(to)),
      orderBy('createdAt', 'desc')
    )
  )
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

// ─── Cierre de caja ───────────────────────────────────────────────────────────
// Registra el cierre del día con el efectivo real contado
// y calcula la diferencia vs lo esperado
export const createCashClose = async ({ expectedCash, actualCash, userId, notes, denominations = null }) => {
  const diff = actualCash - expectedCash
  return addDoc(collection(db, COL_CLOSE), {
    expectedCash,      // lo que debería haber según el sistema
    actualCash,        // lo que Rosa contó físicamente
    difference:  diff, // positivo = sobra, negativo = falta
    notes:       notes || '',
    ...(denominations ? { denominations } : {}),
    userId,
    date:        localDate(), // YYYY-MM-DD
    createdAt:   serverTimestamp(),
  })
}

export const getCashCloses = async (max = 30) => {
  const snap = await getDocs(
    query(collection(db, COL_CLOSE), orderBy('createdAt', 'desc'), limit(max))
  )
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

// ─── Apertura de caja ─────────────────────────────────────────────────────────
const COL_OPEN = 'cashOpens'

export const createCashOpen = ({ amount, userId, notes }) =>
  addDoc(collection(db, COL_OPEN), {
    amount,
    notes: notes || '',
    userId,
    date:      localDate(),
    createdAt: serverTimestamp(),
  })

export const getTodayCashOpen = async () => {
  const start = new Date(); start.setHours(0, 0, 0, 0)
  const snap  = await getDocs(
    query(collection(db, COL_OPEN),
      where('createdAt', '>=', Timestamp.fromDate(start)),
      orderBy('createdAt', 'desc')
    )
  )
  if (snap.empty) return null
  return { id: snap.docs[0].id, ...snap.docs[0].data() }
}
