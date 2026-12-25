import {
  collection, addDoc, updateDoc, doc, getDoc,
  getDocs, query, orderBy, serverTimestamp,
  Timestamp, where, runTransaction,
} from 'firebase/firestore'
import { db } from './config'
import { prorateShipping, ensureBaseUnitCost } from '../lib/proration'
import { normalizePurchase } from '../lib/rcvItems'
import { resolveSupplier } from './suppliers'
import { logMove } from './stockMoves'
import { isOpenPurchase, pendingQty } from '../lib/purchaseStatus'

const COL = 'purchases'

export const createPurchase = async (data) =>
  addDoc(collection(db, COL), {
    ...data,
    ...(await resolveSupplier(data.supplier)),
    status: 'pendiente',
    createdAt: serverTimestamp(),
  })

// Recibe mercadería de una orden.
//
// `lines` va en el mismo orden que los ítems de la compra; cada una trae
// `receiveQty` (lo que llegó ahora) y puede traer productId/salePrice
// corregidos. Sin receiveQty se asume que llegó todo lo pendiente.
//
// Si llegó menos de lo pedido: con `close` la orden se cierra con lo recibido
// (y su total baja), y sin `close` queda "parcial" esperando el resto.
//
// Todo ocurre en UNA transacción (stock, costos, productos nuevos, historial
// y estado), así que no puede quedar a medias ni recibirse dos veces.
export const receivePurchase = (purchaseId, lines, { close = false, userId = null } = {}) =>
  runTransaction(db, async (tx) => {
    // ── Fase 1: lecturas (Firestore las exige antes de cualquier escritura) ──
    const purchaseRef  = doc(db, COL, purchaseId)
    const purchaseSnap = await tx.get(purchaseRef)
    if (!purchaseSnap.exists()) throw new Error('La compra no existe')
    const purchase = normalizePurchase(purchaseSnap.data())
    if (!isOpenPurchase(purchase)) throw new Error('Esta orden ya fue recibida o cancelada')

    const items = (purchase.items || []).map((item, i) => {
      const line = lines[i] || {}
      const max  = pendingQty(item)
      return {
        ...item,
        productId:  line.productId !== undefined ? (line.productId || null) : (item.productId || null),
        salePrice:  Number(line.salePrice ?? item.salePrice) || 0,
        receiveQty: Math.min(max, Math.max(0, Number(line.receiveQty ?? max) || 0)),
      }
    })

    const ids   = [...new Set(items.filter((i) => i.receiveQty > 0 && i.productId).map((i) => i.productId))]
    const snaps = await Promise.all(ids.map((id) => tx.get(doc(db, 'products', id))))
    // Estado vivo de cada producto: un mismo producto puede venir en dos líneas
    const live  = new Map(snaps.filter((s) => s.exists()).map((s) => [s.id, { ...s.data() }]))
    const created = new Map() // nombre → id, por si un producto nuevo viene repetido

    // ── Fase 2: escrituras ──
    const reason = `Compra a ${purchase.supplier}`
    const receivedItems = items.map(({ receiveQty, ...item }) => {
      if (receiveQty === 0) return item

      // Si se compra por paquete pero se vende por unidad (packSize > 1), el
      // stock y el costo se guardan por unidad
      const packSize    = item.packSize > 0 ? item.packSize : 1
      const units       = receiveQty * packSize
      const costPerUnit = Math.round((item.unitCost || 0) / packSize)
      const netoPerUnit = Math.round((item.costNeto || 0) / packSize)
      let productId     = item.productId && live.has(item.productId) ? item.productId : created.get(item.name)

      if (productId) {
        const prod  = live.get(productId)
        const after = (prod.stock || 0) + units
        const data  = { stock: after }
        if (packSize > 1) data.unitsPerPackage = packSize
        if (costPerUnit > 0 && costPerUnit !== prod.cost) {
          data.cost          = costPerUnit
          data.costUpdatedAt = serverTimestamp()
        }
        if (netoPerUnit > 0 && netoPerUnit !== prod.costNeto) data.costNeto = netoPerUnit
        if (item.salePrice > 0 && item.salePrice !== prod.price) data.price = item.salePrice
        tx.update(doc(db, 'products', productId), data)
        live.set(productId, { ...prod, ...data })
        logMove(tx, productId, { type: 'compra', delta: units, after, reason, userId })
      } else {
        const ref  = doc(collection(db, 'products'))
        const data = {
          name:      item.name,
          price:     item.salePrice || 0,
          cost:      costPerUnit,
          costNeto:  netoPerUnit,
          stock:     units,
          unitsPerPackage: packSize,
          minStock:  item.minStock  || 5,
          category:  item.category  || 'Otros',
          barcode:   item.barcode   || '',
          unit:      item.unit      || 'unidad',
        }
        productId = ref.id
        tx.set(ref, { ...data, createdAt: serverTimestamp() })
        live.set(productId, data)
        created.set(item.name, productId)
        logMove(tx, productId, { type: 'compra', delta: units, after: units, reason, userId })
      }

      return { ...item, productId, receivedQty: (Number(item.receivedQty) || 0) + receiveQty }
    })

    const incomplete = receivedItems.some((i) => pendingQty(i) > 0)
    const data = { items: receivedItems }

    if (incomplete && !close) {
      data.status = 'parcial'
      data.lastReceivedAt = serverTimestamp()
    } else {
      data.status     = 'recibido'
      data.receivedAt = serverTimestamp()
      if (incomplete) {
        // Se cierra con lo que llegó: la compra pasa a valer lo recibido
        data.items = receivedItems.map((i) => {
          const qty = Number(i.receivedQty) || 0
          return qty === i.qty ? i : { ...i, orderedQty: i.qty, qty, subtotal: qty * (i.unitCost || 0) }
        })
        data.orderedTotal = purchase.total || 0
        data.total        = data.items.reduce((a, i) => a + (i.subtotal || 0), 0)
      }
    }
    tx.update(purchaseRef, data)

    return {
      status:  data.status,
      // Para ofrecer imprimir sus etiquetas
      received: items.map((i, idx) => ({
        productId: receivedItems[idx].productId,
        units:     i.receiveQty * (i.packSize > 0 ? i.packSize : 1),
      })).filter((r) => r.units > 0),
    }
  })

// Solo se cancela lo que no ha llegado: si ya se recibió algo, corresponde
// cerrar la orden con lo recibido
export const cancelPurchase = (purchaseId) =>
  runTransaction(db, async (tx) => {
    const ref  = doc(db, COL, purchaseId)
    const snap = await tx.get(ref)
    if (snap.data()?.status !== 'pendiente') throw new Error('Solo se pueden cancelar órdenes pendientes')
    tx.update(ref, { status: 'cancelado', cancelledAt: serverTimestamp() })
  })

// Editar los datos de cabecera de una compra: proveedor, fecha, notas y
// costo de envío.
//
// Si cambia el costo de envío, se vuelve a prorratear entre los productos
// (el envío está repartido DENTRO del costo de cada uno) y, si la compra ya
// fue recibida, se corrigen también los costos en el inventario.
//
// Salvaguarda importante: un producto solo se corrige si su costo actual
// sigue siendo el que dejó ESTA compra. Si después se compró el mismo
// producto más barato/caro en otra orden, ese costo más nuevo manda y no se
// pisa — se informa en `skipped` para que el usuario lo sepa.
export const updatePurchase = async (purchaseId, changes) => {
  const ref  = doc(db, COL, purchaseId)
  const snap = await getDoc(ref)
  if (!snap.exists()) throw new Error('La compra no existe')
  const purchase = normalizePurchase(snap.data())

  const data = { updatedAt: serverTimestamp() }
  if (changes.supplier !== undefined && changes.supplier !== purchase.supplier) {
    Object.assign(data, await resolveSupplier(changes.supplier))
  }
  if (changes.notes    !== undefined) data.notes    = changes.notes
  if (changes.fecha)                  data.createdAt = Timestamp.fromDate(changes.fecha)

  const oldShipping = Number(purchase.shippingCost) || 0
  const newShipping = Number(changes.shippingCost) || 0
  const shippingChanged =
    changes.shippingCost !== undefined && newShipping !== oldShipping

  const result = { updated: [], skipped: [] }

  if (!shippingChanged) {
    await updateDoc(ref, data)
    return result
  }

  // ── Re-prorratear los ítems de la compra ──
  const withBase   = ensureBaseUnitCost(purchase.items || [], oldShipping)
  const reprorated = prorateShipping(withBase, newShipping)

  data.shippingCost = newShipping
  data.items        = reprorated
  data.total        = reprorated.reduce((a, i) => a + (i.subtotal || 0), 0)
  data.totalNeto    = reprorated.reduce((a, i) => a + i.qty * (i.costNeto || 0), 0)

  // ── Corregir costos en inventario (solo si ya se recibió) ──
  if (purchase.status === 'recibido' || purchase.status === 'parcial') {
    const oldByProduct = new Map()
    withBase.forEach((i) => { if (i.productId) oldByProduct.set(i.productId, i) })

    const targets = reprorated.filter((i) => i.productId)

    if (targets.length > 0) {
      await runTransaction(db, async (tx) => {
        // Fase 1: leer (Firestore exige todas las lecturas antes de escribir)
        const reads = []
        for (const item of targets) {
          const pRef  = doc(db, 'products', item.productId)
          const pSnap = await tx.get(pRef)
          if (pSnap.exists()) reads.push({ item, pRef, data: pSnap.data() })
        }

        // Fase 2: escribir
        for (const { item, pRef, data: prod } of reads) {
          const packSize    = item.packSize > 0 ? item.packSize : 1
          const oldItem     = oldByProduct.get(item.productId)
          const oldPerUnit  = Math.round((oldItem?.unitCost || 0) / packSize)
          const newPerUnit  = Math.round(item.unitCost / packSize)
          const newNetoUnit = Math.round((item.costNeto || 0) / packSize)

          // ¿El costo en inventario sigue siendo el que dejó esta compra?
          if (prod.cost !== oldPerUnit) {
            result.skipped.push({ name: item.name, actual: prod.cost, esperado: oldPerUnit })
            continue
          }

          tx.update(pRef, {
            cost:          newPerUnit,
            costNeto:      newNetoUnit,
            costUpdatedAt: serverTimestamp(),
          })
          result.updated.push({ name: item.name, de: oldPerUnit, a: newPerUnit })
        }
      })
    }
  }

  await updateDoc(ref, data)
  return result
}

export const getPurchases = async () => {
  const snap = await getDocs(query(collection(db, COL), orderBy('createdAt', 'desc')))
  return snap.docs.map((d) => normalizePurchase({ id: d.id, ...d.data() }))
}

export const getPurchasesByRange = async (from, to) => {
  const snap = await getDocs(
    query(collection(db, COL),
      where('createdAt', '>=', Timestamp.fromDate(from)),
      where('createdAt', '<=', Timestamp.fromDate(to)),
      orderBy('createdAt', 'desc')
    )
  )
  return snap.docs.map((d) => normalizePurchase({ id: d.id, ...d.data() }))
}
