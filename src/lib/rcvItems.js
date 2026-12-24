// Convierte un ítem de DTE (tal como lo entrega parseXML) al formato que usan
// las compras en la app: name / qty / unitCost (CON IVA) / costNeto.
//
// OJO: en una factura afecta el precio del DTE viene NETO. Las excepciones son
// la factura exenta (tipo 34), los ítems marcados como exentos y los
// documentos que declaran montos brutos (MntBruto = 1).
//
// La misma lógica existe en functions/rcvItems.js, que es la que usa la
// importación nueva. Esta cubre las compras antiguas del SII que quedaron
// guardadas con el formato del DTE y por eso no se podían recibir.
const IVA = 1.19

export function toPurchaseItem(raw, { exento = false } = {}) {
  const qty = Number(raw.cantidad) || 1
  // montoItem ya trae aplicado el descuento de la línea; precioUnit no
  const precio = Number(raw.montoItem) > 0
    ? Number(raw.montoItem) / qty
    : Number(raw.precioUnit) || 0
  const sinIva   = exento || raw.exento === true
  const bruto    = raw.precioConIva === true
  const unitCost = Math.round(sinIva || bruto ? precio : precio * IVA)
  const costNeto = Math.round(!sinIva && bruto ? precio / IVA : precio)

  return {
    productId:    raw.productId || null,
    name:         raw.nombre || 'Producto sin nombre',
    qty,
    packSize:     1,
    unitCost,
    baseUnitCost: unitCost,
    costNeto,
    salePrice:    0,
    category:     'Otros',
    barcode:      typeof raw.codigo === 'string' ? raw.codigo : '',
    minStock:     5,
    unit:         raw.unidad || 'unidad',
    subtotal:     qty * unitCost,
    isNew:        !raw.productId,
  }
}

// Deja los ítems de una compra en el formato de la app. Los que ya lo tienen
// pasan sin cambios.
export function normalizePurchase(purchase) {
  if (!purchase.items?.some((i) => i.nombre !== undefined && i.name === undefined)) return purchase
  const exento = Number(purchase.montoIva) === 0
  return {
    ...purchase,
    items: purchase.items.map((i) =>
      i.nombre !== undefined && i.name === undefined ? toPurchaseItem(i, { exento }) : i
    ),
  }
}
