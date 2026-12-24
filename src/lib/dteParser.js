// Lee facturas electrónicas (DTE) en XML. Sirve tanto para un documento suelto
// como para un envío con varios adentro.

const kids = (el, name) => (el ? [...el.children].filter((c) => c.localName === name) : [])
const text = (el, ...path) => {
  let cur = el
  for (const name of path) cur = kids(cur, name)[0]
  return cur?.textContent.trim() || ''
}

// Los DTE vienen casi siempre en ISO-8859-1: leerlos como UTF-8 rompe las tildes
export function decodeXML(buffer) {
  const head = new TextDecoder('latin1').decode(buffer.slice(0, 200))
  const enc  = head.match(/encoding=["']([\w-]+)["']/i)?.[1] || 'utf-8'
  try { return new TextDecoder(enc).decode(buffer) } catch { return new TextDecoder('latin1').decode(buffer) }
}

// Código de barras del ítem. Los códigos internos del proveedor no sirven:
// podrían coincidir por casualidad con otro producto.
function barcodeOf(detail) {
  const codes = kids(detail, 'CdgItem').map((c) => ({ type: text(c, 'TpoCodigo'), value: text(c, 'VlrCodigo') }))
  const found = codes.find((c) => /EAN|UPC|GTIN|DUN/i.test(c.type)) || codes.find((c) => /^(\d{8}|\d{12,14})$/.test(c.value))
  return found?.value || ''
}

export function parseDTEs(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new Error('El archivo no es un XML válido')
  const docs = [...doc.getElementsByTagNameNS('*', 'Documento')]
  if (docs.length === 0) throw new Error('El archivo no contiene una factura electrónica')

  return docs.map((d) => {
    const head = kids(d, 'Encabezado')[0]
    const precioConIva = text(head, 'IdDoc', 'MntBruto') === '1' // lo normal es neto
    return {
      folio: text(head, 'IdDoc', 'Folio'),
      tipo:  text(head, 'IdDoc', 'TipoDTE'),
      rut:   text(head, 'Emisor', 'RUTEmisor'),
      razonSocial: text(head, 'Emisor', 'RznSoc'),
      items: kids(d, 'Detalle').map((i) => ({
        nombre:     text(i, 'NmbItem') || text(i, 'DscItem') || 'Producto sin nombre',
        codigo:     barcodeOf(i),
        cantidad:   Number(text(i, 'QtyItem')) || 1,
        unidad:     text(i, 'UnmdItem') || 'unidad',
        precioUnit: Number(text(i, 'PrcItem')) || 0,
        descuento:  Number(text(i, 'DescuentoPct')) || 0,
        montoItem:  Number(text(i, 'MontoItem')) || 0,
        precioConIva,
        exento:     text(i, 'IndExe') === '1',
      })),
    }
  })
}

const cleanRut = (rut) => String(rut || '').replace(/[^\dkK]/g, '').toUpperCase()

export const isSameDTE = (rcvDoc, dte) =>
  Number(rcvDoc.folio) === Number(dte.folio) &&
  cleanRut(rcvDoc.rutEmisor) === cleanRut(dte.rut) &&
  (!rcvDoc.tipo || !dte.tipo || Number(rcvDoc.tipo) === Number(dte.tipo))
