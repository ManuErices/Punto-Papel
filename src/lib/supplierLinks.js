// Une proveedores y compras. Quien aparece en una compra es un proveedor,
// aunque todavía no tenga ficha; "Comcr" y "comcr" son el mismo.
import { normalize } from './text'
import { isOpenPurchase, purchasesTotal } from './purchaseStatus'

const BY_NAME = 'nombre:' // id de los que aún no tienen ficha
const OTHER   = 'otro'

export const supplierPath = (name) => `/proveedores?id=${encodeURIComponent(BY_NAME + normalize(name))}`

// El enlace por nombre sirve también cuando el proveedor ya tiene ficha
export const findSupplier = (rows, id) =>
  rows.find((s) => s.id === id) ||
  (id?.startsWith(BY_NAME) ? rows.find((s) => normalize(s.name) === id.slice(BY_NAME.length)) : undefined)

// Devuelve cada proveedor con sus compras. `purchases`: de la más nueva a la
// más antigua. Los que no tienen ficha llevan `unregistered: true`
export function linkSuppliers(suppliers, purchases) {
  const rows   = suppliers.map((s) => ({ ...s, history: [] }))
  const byId   = new Map(rows.map((s) => [s.id, s]))
  const byName = new Map(rows.map((s) => [normalize(s.name), s]))
  for (const p of purchases) {
    const name = normalize(p.supplier)
    let row = byId.get(p.supplierId) || byName.get(name)
    if (!row) {
      if (!name || name === OTHER) continue
      row = { id: BY_NAME + name, name: p.supplier.trim(), unregistered: true, history: [] }
      byName.set(name, row)
      rows.push(row)
    }
    row.history.push(p)
  }
  return rows.map((s) => ({
    ...s,
    count:   s.history.length,
    total:   purchasesTotal(s.history),
    pending: s.history.filter(isOpenPurchase).length,
    last:    s.history[0]?.createdAt?.toMillis?.() || 0,
  }))
}
