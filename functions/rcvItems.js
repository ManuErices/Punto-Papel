// Convierte un ítem de DTE (tal como lo entrega parseXML) al formato que usan
// las compras en la app: name / qty / unitCost (CON IVA) / costNeto.
//
// OJO: en una factura afecta el precio del DTE viene NETO. Las excepciones son
// la factura exenta (tipo 34), los ítems marcados como exentos y los
// documentos que declaran montos brutos (MntBruto = 1).
//
// La misma lógica existe en src/lib/rcvItems.js para las compras antiguas que
// quedaron guardadas con el formato del DTE.
const IVA = 1.19

function toPurchaseItem(raw, { exento = false } = {}) {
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

module.exports = { toPurchaseItem }
