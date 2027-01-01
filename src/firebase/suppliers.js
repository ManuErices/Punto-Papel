import {
  collection, addDoc, updateDoc, deleteDoc, writeBatch,
  doc, getDocs, query, where, orderBy, serverTimestamp,
} from 'firebase/firestore'
import { db } from './config'
import { normalize } from '../lib/text'

const COL = 'suppliers'

// Proveedores habituales: se ofrecen aunque todavía no estén registrados
const DEFAULT_SUPPLIERS = [
  'Dimeiggs', 'Embalados', 'Comercial La Papa', 'Mayorista 7', 'Surtiventas',
  'Dipisa', 'Papeles Omega', 'Tecno Insumos', 'PCFactory', 'MercadoLibre',
]
export const OTHER_SUPPLIER = 'Otro'

export const getSuppliers = async () => {
  const snap = await getDocs(query(collection(db, COL), orderBy('name')))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

// Nombres para elegir en una compra: los registrados más los habituales
export const supplierNames = (suppliers) => {
  const known = new Set(suppliers.map((s) => normalize(s.name)))
  return [
    ...suppliers.map((s) => s.name),
    ...DEFAULT_SUPPLIERS.filter((n) => !known.has(normalize(n))),
  ].sort((a, b) => a.localeCompare(b, 'es')).concat(OTHER_SUPPLIER)
}

// Devuelve { supplierId, supplier } para guardar en una compra. Si el
// proveedor no está registrado, lo crea para que aparezca en Proveedores.
// Las facturas del SII traen el RUT, que manda sobre el nombre.
export const resolveSupplier = async (name, rut = null) => {
  const clean = String(name || '').trim()
  if (!clean || normalize(clean) === normalize(OTHER_SUPPLIER)) {
    return { supplierId: null, supplier: OTHER_SUPPLIER }
  }
  const suppliers = await getSuppliers()
  const found = (rut && suppliers.find((s) => s.rut === rut)) ||
    suppliers.find((s) => normalize(s.name) === normalize(clean))
  if (found) return { supplierId: found.id, supplier: found.name }
  const ref = await addSupplier({ name: clean, contact: '', phone: '', email: '', category: '', notes: '', ...(rut ? { rut } : {}) })
  return { supplierId: ref.id, supplier: clean }
}

export const addSupplier = (data) =>
  addDoc(collection(db, COL), { ...data, createdAt: serverTimestamp() })

// Deja las compras apuntando al proveedor y con su nombre actual
const linkPurchases = async (id, name, purchaseIds) => {
  for (let i = 0; i < purchaseIds.length; i += 400) {
    const batch = writeBatch(db)
    purchaseIds.slice(i, i + 400).forEach((pid) =>
      batch.update(doc(db, 'purchases', pid), { supplierId: id, supplier: name }))
    await batch.commit()
  }
}

// Crea la ficha de quien solo aparecía en compras, y se las vincula
export const registerSupplier = async (data, purchases) => {
  const ref = await addSupplier(data)
  await linkPurchases(ref.id, data.name, purchases.map((p) => p.id))
  return ref.id
}

// Al cambiar el nombre se actualizan también sus compras: las antiguas se
// vinculan solo por nombre y de otro modo perderían el historial
export const updateSupplier = async (id, data, oldName, purchases = []) => {
  await updateDoc(doc(db, COL, id), data)
  if (!data.name || !oldName || data.name === oldName) return
  // Más las creadas después de abrir la pantalla
  const recent = await getDocs(query(collection(db, 'purchases'), where('supplierId', '==', id)))
  await linkPurchases(id, data.name, [...new Set([...purchases.map((p) => p.id), ...recent.docs.map((d) => d.id)])])
}

export const deleteSupplier = (id) =>
  deleteDoc(doc(db, COL, id))
