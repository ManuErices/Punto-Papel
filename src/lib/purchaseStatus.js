export const PURCHASE_STATUS = {
  pendiente: { label: 'Pendiente',         variant: 'low' },
  parcial:   { label: 'Recibida en parte', variant: 'low' },
  recibido:  { label: 'Recibido',          variant: 'ok' },
  cancelado: { label: 'Cancelado',         variant: 'danger' },
  credito:   { label: 'Nota de crédito',   variant: 'default' }, // resta del total comprado, no mueve stock
}

// Órdenes a las que todavía les falta mercadería
export const isOpenPurchase = (p) => p.status === 'pendiente' || p.status === 'parcial'

// Lo que falta por llegar de un ítem
export const pendingQty = (item) => Math.max(0, (Number(item.qty) || 0) - (Number(item.receivedQty) || 0))

// Lo comprado de verdad: sin canceladas y descontando notas de crédito
export const purchasesTotal = (purchases) =>
  purchases.reduce((a, p) => a + (p.status === 'cancelado' ? 0 : p.total || 0), 0)
