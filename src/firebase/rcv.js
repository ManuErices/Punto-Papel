import {
  collection, getDocs, query, orderBy, where, doc,
  updateDoc, serverTimestamp, runTransaction,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from './config'
import { resolveSupplier } from './suppliers'
import { toPurchaseItem } from '../lib/rcvItems'

const COL = 'rcv_imports'

export const isCreditNote = (rcvDoc) => Number(rcvDoc.tipo) === 61
// Las notas de crédito y débito corrigen montos: no traen mercadería
export const bringsStock  = (rcvDoc) => rcvDoc.items?.length > 0 && ![56, 61].includes(Number(rcvDoc.tipo))

// Trae los documentos del SII y los deja guardados en rcv_imports
export const consultarRCV = (periodo) =>
  httpsCallable(functions, 'getRCV')({ periodo })

export const getRCVImports = async (periodo) => {
  const snap = await getDocs(query(
    collection(db, COL), where('periodo', '==', periodo), orderBy('createdAt', 'desc')
  ))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export const saveRCVItems = (id, items) =>
  updateDoc(doc(db, COL, id), { tieneXML: true, items })

// Convierte un documento del SII en una compra. No toca el stock: si trae
// productos la compra queda pendiente y se recibe con la misma pantalla que
// cualquier orden, revisando a qué producto se suma cada línea.
export async function importRCVDoc(rcvDoc, userId) {
  const supplier = await resolveSupplier(rcvDoc.razonSocial, rcvDoc.rutEmisor)
  return runTransaction(db, async (tx) => {
    const rcvRef = doc(db, COL, rcvDoc.id)
    const snap   = await tx.get(rcvRef)
    if (!snap.exists() || snap.data().importado) throw new Error('Este documento ya fue importado')

    const credit = isCreditNote(rcvDoc)
    const sign   = credit ? -1 : 1
    const amount = (n) => sign * Math.abs(Number(n) || 0)
    const exento = Number(rcvDoc.tipo) === 34
    const data = {
      ...supplier,
      supplierRut:  rcvDoc.rutEmisor || '',
      folio:        rcvDoc.folio ?? null,
      fechaEmision: rcvDoc.fechaEmision || '',
      notes:        `${credit ? 'Nota de crédito' : 'Importado desde SII'} · Folio ${rcvDoc.folio}`,
      items:        (rcvDoc.items || []).map((i) => toPurchaseItem(i, { exento })),
      total:        amount(rcvDoc.montoTotal),
      montoNeto:    amount(rcvDoc.montoNeto),
      montoIva:     amount(rcvDoc.montoIva),
      status:       credit ? 'credito' : bringsStock(rcvDoc) ? 'pendiente' : 'recibido',
      origenRCV:    true,
      rcvDocId:     rcvDoc.id,
      userId,
    }
    const ref = doc(collection(db, 'purchases'))
    tx.set(ref, { ...data, createdAt: serverTimestamp() })
    tx.update(rcvRef, { importado: true, importadoAt: serverTimestamp(), purchaseId: ref.id })
    return { id: ref.id, ...data }
  })
}
