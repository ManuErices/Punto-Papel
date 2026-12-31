const { onCall, HttpsError } = require('firebase-functions/v2/https')
const admin  = require('firebase-admin')
const { Timestamp, FieldValue } = require('firebase-admin/firestore')
const axios  = require('axios')
const xml2js = require('xml2js')
const { toPurchaseItem } = require('./rcvItems')
const marketing = require('./marketing')

admin.initializeApp()
const db = admin.firestore()

const BASEAPI_KEY  = process.env.BASEAPI_KEY
const SII_RUT      = process.env.SII_RUT
const SII_PASSWORD = process.env.SII_PASSWORD

const callOpts = {
  cors:   true,           // permite cualquier origen — fix CORS
  region: 'us-central1',
}

// Las funciones son públicas en internet: sin esto cualquiera podría llamarlas
const requireAuth = (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Debes iniciar sesión')
}

// Compras y SII son solo de administradores. Sin rol asignado se es administrador.
const requireAdmin = (request) => {
  requireAuth(request)
  if (request.auth.token?.role === 'operador') {
    throw new HttpsError('permission-denied', 'Solo un administrador puede hacer esto')
  }
}

// ─── Usuarios y roles ─────────────────────────────────────────────────────────
exports.listUsers = onCall(callOpts, async (request) => {
  requireAdmin(request)
  const { users } = await admin.auth().listUsers(1000)
  return {
    users: users.map((u) => ({
      uid:        u.uid,
      email:      u.email || '(sin correo)',
      role:       u.customClaims?.role === 'operador' ? 'operador' : 'admin',
      lastSignIn: u.metadata.lastSignInTime || null,
    })),
  }
})

exports.setUserRole = onCall(callOpts, async (request) => {
  requireAdmin(request)
  const { uid, role } = request.data
  if (!uid || !['admin', 'operador'].includes(role)) throw new HttpsError('invalid-argument', 'Rol no válido')
  // Evita quedarse sin ningún administrador por error
  if (uid === request.auth.uid) throw new HttpsError('failed-precondition', 'No puedes cambiar tu propio rol')
  const user = await admin.auth().getUser(uid)
  await admin.auth().setCustomUserClaims(uid, { ...user.customClaims, role })
  return { success: true }
})

// ─── Función 1: Consultar RCV ─────────────────────────────────────────────────
exports.getRCV = onCall(callOpts, async (request) => {
  requireAdmin(request)
  const { periodo } = request.data
  if (!periodo) throw new HttpsError('invalid-argument', 'Se requiere el período (ej: 2025-03)')

  try {
    const response = await axios.post(
      `https://api.baseapi.cl/api/v1/sii/rcv/${periodo}/compra`,
      { rut: SII_RUT, password: SII_PASSWORD },
      { headers: { 'x-api-key': BASEAPI_KEY, 'Content-Type': 'application/json' } }
    )

    const documentos = response.data?.data?.documentos || []

    const refs = documentos.map((doc) =>
      db.collection('rcv_imports').doc(`${periodo}_${doc.folio}_${doc.rutEmisor}`))
    const snaps = refs.length > 0 ? await db.getAll(...refs) : []

    const batch = db.batch()
    documentos.forEach((doc, i) => {
      batch.set(refs[i], {
        ...doc,
        periodo,
        // Solo para documentos nuevos: al volver a consultar un período no se
        // debe perder qué facturas ya se importaron
        ...(snaps[i].exists ? {} : {
          importado:   false,
          importadoAt: null,
          createdAt:   admin.firestore.FieldValue.serverTimestamp(),
        }),
      }, { merge: true })
    })
    await batch.commit()

    return {
      success:    true,
      periodo,
      cantidad:   documentos.length,
      total:      response.data?.data?.totales?.total || 0,
      documentos,
    }
  } catch (err) {
    console.error('Error getRCV:', err.message)
    throw new HttpsError('internal', err.response?.data?.message || err.message)
  }
})

// ─── Función 2: Parsear XML ───────────────────────────────────────────────────
exports.parseXML = onCall(callOpts, async (request) => {
  requireAdmin(request)
  const { xmlContent, rcvDocId } = request.data
  if (!xmlContent) throw new HttpsError('invalid-argument', 'Se requiere el contenido XML')

  try {
    const parser = new xml2js.Parser({ explicitArray: false, ignoreAttrs: false })
    const result = await parser.parseStringPromise(xmlContent)

    const dte    = result?.DTE || result?.['sii:DTE'] || result
    const doc    = dte?.Documento || dte?.['sii:Documento']
    const encab  = doc?.Encabezamiento || doc?.Encabezado
    const detalle= doc?.Detalle

    const detalleArray = Array.isArray(detalle) ? detalle : detalle ? [detalle] : []

    // MntBruto = 1: las líneas vienen con IVA incluido (lo normal es neto)
    const precioConIva = String(encab?.IdDoc?.MntBruto || '') === '1'

    const items = detalleArray.map((d) => ({
      nombre:     d.NmbItem    || d.DscItem || 'Producto sin nombre',
      codigo:     d.CdgItem?.VlrCodigo || d.CdgItem || '',
      cantidad:   Number(d.QtyItem)    || 1,
      unidad:     d.UnmdItem   || 'unidad',
      precioUnit: Number(d.PrcItem)    || 0,
      descuento:  Number(d.DescuentoPct) || 0,
      montoItem:  Number(d.MontoItem)  || 0,
      precioConIva,
      exento:     String(d.IndExe || '') === '1',
    }))

    const emisor = {
      rut:        encab?.Emisor?.RUTEmisor || '',
      razonSocial:encab?.Emisor?.RznSoc    || '',
      folio:      encab?.IdDoc?.Folio      || '',
      fecha:      encab?.IdDoc?.FchEmis    || '',
      montoNeto:  Number(encab?.Totales?.MntNeto)  || 0,
      montoIva:   Number(encab?.Totales?.IVA)      || 0,
      montoTotal: Number(encab?.Totales?.MntTotal) || 0,
    }

    if (rcvDocId) {
      await db.collection('rcv_imports').doc(rcvDocId).update({
        tieneXML: true, items, emisorXML: emisor,
      })
    }

    return { success: true, items, emisor }
  } catch (err) {
    console.error('Error parseXML:', err.message)
    throw new HttpsError('internal', 'Error al parsear el XML: ' + err.message)
  }
})

// ─── Función 4: Parsear pedido de proveedor con IA ────────────────────────────
// Recibe el texto ya extraído de un PDF (cualquier proveedor, cualquier
// formato) y devuelve los productos estructurados. Reemplaza la necesidad de
// escribir un parser a medida por cada proveedor nuevo.
//
// La API key vive SOLO aquí (nunca en el frontend). Dos formas de configurarla:
//   A) functions/.env  →  ANTHROPIC_API_KEY=sk-ant-...   (igual que BASEAPI_KEY)
//   B) Secret Manager  →  firebase functions:secrets:set ANTHROPIC_API_KEY
//      (con esta opción hay que agregar secrets: ['ANTHROPIC_API_KEY']
//       a las opciones de la función, abajo)
//
// Se lee dentro del handler, no al cargar el módulo, para que funcione con
// ambos métodos.

// Modelo: Sonnet 5 da buena precisión en extracción de tablas por ~$0.03 por
// pedido. Para bajar costo se puede cambiar a 'claude-haiku-4-5-20251001'
// (~$0.01 por pedido), a costa de algo de precisión en PDFs desordenados.
const AI_MODEL = 'claude-sonnet-5'

const EXTRACTION_PROMPT = `Eres un extractor de datos de pedidos y facturas de proveedores de una papelería chilena.

Recibirás el texto plano extraído de un PDF (el orden de las líneas puede estar desordenado porque viene de una tabla). Devuelve SOLO un objeto JSON válido, sin explicaciones, sin markdown, sin backticks.

Formato exacto:
{
  "supplierName": "nombre del proveedor si aparece, o null",
  "priceBasis": "iva" | "neto" | "unknown",
  "documentTotal": number | null,
  "shippingCost": number | null,
  "items": [
    { "name": "...", "code": "SKU o código si aparece, o null", "qty": number, "unitPrice": number, "lineTotal": number | null }
  ]
}

Reglas:
- "unitPrice" es SIEMPRE el precio por UNA unidad. Si el PDF solo muestra el total de la línea, divídelo por la cantidad.
- "lineTotal" es el total de esa línea tal como aparece en el PDF; null si no aparece.
- "priceBasis" describe si los precios del documento incluyen IVA:
  · "neto" si el documento dice explícitamente "neto", "sin IVA", "+ IVA" o similar
  · "iva" si dice "IVA incluido", "con IVA", o es claramente un precio final al público
  · "unknown" si el documento no lo aclara. NO adivines.
- Si el documento muestra precio neto Y precio con IVA para el mismo producto, usa el precio CON IVA en "unitPrice" y pon "priceBasis": "iva".
- Montos en pesos chilenos: "$1.234" son 1234 pesos. El punto es separador de miles, no decimal.
- Incluye TODOS los productos, aunque el documento tenga varias páginas y repita encabezados.
- Ignora encabezados de tabla, direcciones, datos de despacho, métodos de pago y pies de página.
- Si no logras identificar ningún producto, devuelve "items": [].`

exports.parseOrderWithAI = onCall(
  {
    ...callOpts,
    timeoutSeconds: 300, // la IA puede tardar en pedidos largos (default v2: 60s)
    memory:         '512MiB',
  },
  async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Debes iniciar sesión')

  const { text } = request.data
  if (!text || typeof text !== 'string') {
    throw new HttpsError('invalid-argument', 'Se requiere el texto del PDF')
  }

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    throw new HttpsError('failed-precondition', 'Falta configurar ANTHROPIC_API_KEY en las Cloud Functions')
  }

  // Tope de seguridad para no disparar el costo con un PDF gigante
  const clipped = text.slice(0, 60000)

  try {
    const response = await axios.post(
      'https://api.anthropic.com/v1/messages',
      {
        model:      AI_MODEL,
        max_tokens: 16000,
        system:     EXTRACTION_PROMPT,
        messages:   [{ role: 'user', content: clipped }],
      },
      {
        headers: {
          'x-api-key':         apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type':      'application/json',
        },
        timeout: 240000,
      }
    )

    const raw = (response.data?.content || [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim()

    // Por si el modelo igual envuelve la respuesta en ```json
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()

    let parsed
    try {
      parsed = JSON.parse(cleaned)
    } catch {
      console.error('Respuesta no-JSON de la IA:', cleaned.slice(0, 500))
      throw new HttpsError('internal', 'La IA no devolvió un JSON válido. Intenta de nuevo.')
    }

    const items = Array.isArray(parsed.items) ? parsed.items : []

    return {
      success:       true,
      supplierName:  parsed.supplierName  ?? null,
      priceBasis:    parsed.priceBasis    ?? 'unknown',
      documentTotal: parsed.documentTotal ?? null,
      shippingCost:  parsed.shippingCost  ?? null,
      items,
      usage:         response.data?.usage || null,
    }
  } catch (err) {
    if (err instanceof HttpsError) throw err
    console.error('Error parseOrderWithAI:', err.response?.data || err.message)
    throw new HttpsError('internal', err.response?.data?.error?.message || err.message)
  }
})

// ─── Función 5: Consultar precio de mercado con búsqueda web ──────────────────
// Recibe una lista de productos y busca en internet a cuánto se venden en
// Chile, para poder sugerir un precio de venta.
//
// OJO con el costo: cada búsqueda web cuesta USD 0,01 más los tokens de los
// resultados (que son voluminosos). Sale del orden de $40-60 pesos por
// producto, así que se limita el lote y conviene guardar el resultado en el
// producto para no repetir la consulta.
const MARKET_PRICE_PROMPT = `Eres un asistente que investiga precios de venta al público en Chile para productos de librería/papelería.

Para cada producto que recibas, busca en internet a cuánto se vende al público en Chile (tiendas como Jumbo, Lider, Falabella, Paris, Easy, Sodimac, PC Factory, MercadoLibre, librerías online chilenas, etc).

Devuelve SOLO un objeto JSON válido, sin explicaciones, sin markdown, sin backticks:
{
  "results": [
    {
      "id": "el id exacto que recibiste",
      "marketPrice": number | null,
      "priceRange": { "min": number, "max": number } | null,
      "sources": ["nombre de la tienda", "..."],
      "confidence": "alta" | "media" | "baja",
      "note": "una frase corta en español explicando qué encontraste"
    }
  ]
}

Reglas CRÍTICAS:
- NUNCA inventes un precio. Si no encuentras el producto o algo equivalente, devuelve "marketPrice": null y explica por qué en "note". Un null es MUCHO mejor que un número inventado: estos precios se usan para fijar precios de venta reales.
- "marketPrice" en pesos chilenos, precio al público CON IVA, como número entero sin puntos ni símbolo.
- Si encuentras varios precios, usa la mediana en "marketPrice" y el rango en "priceRange".
- "confidence": "alta" si encontraste el producto exacto en 2 o más tiendas; "media" si encontraste el producto exacto en una sola tienda o productos muy equivalentes; "baja" si solo encontraste productos similares pero no el mismo (marca o formato distinto).
- Si el producto es genérico (ej. "cartulina color"), busca el precio típico de ese tipo de producto y usa confidence "baja" o "media" según qué tan comparable sea.
- Responde con un objeto por CADA producto recibido, respetando el id.`

exports.lookupMarketPrices = onCall(
  {
    ...callOpts,
    timeoutSeconds: 540, // las búsquedas web toman tiempo
    memory:         '512MiB',
  },
  async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Debes iniciar sesión')

  const { items } = request.data
  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpsError('invalid-argument', 'Se requiere una lista de productos')
  }
  // Tope por lote: controla costo y evita que la función se pase del timeout
  if (items.length > 15) {
    throw new HttpsError('invalid-argument', 'Máximo 15 productos por consulta')
  }

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    throw new HttpsError('failed-precondition', 'Falta configurar ANTHROPIC_API_KEY en las Cloud Functions')
  }

  const lista = items
    .map((i) => `- id: ${i.id} | producto: ${i.name}`)
    .join('\n')

  try {
    const response = await axios.post(
      'https://api.anthropic.com/v1/messages',
      {
        model:      AI_MODEL,
        max_tokens: 8000,
        system:     MARKET_PRICE_PROMPT,
        messages:   [{ role: 'user', content: `Investiga el precio de venta al público en Chile de estos productos:\n\n${lista}` }],
        tools:      [{ type: 'web_search_20250305', name: 'web_search', max_uses: items.length * 2 }],
      },
      {
        headers: {
          'x-api-key':         apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type':      'application/json',
        },
        timeout: 480000,
      }
    )

    // Con web_search la respuesta trae bloques de tool use intercalados;
    // el JSON viene en los bloques de texto.
    const raw = (response.data?.content || [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim()

    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
    // Por si el modelo deja texto antes/después del JSON
    const start = cleaned.indexOf('{')
    const end   = cleaned.lastIndexOf('}')
    const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned

    let parsed
    try {
      parsed = JSON.parse(slice)
    } catch {
      console.error('Respuesta no-JSON en lookupMarketPrices:', cleaned.slice(0, 500))
      throw new HttpsError('internal', 'La IA no devolvió un JSON válido. Intenta de nuevo.')
    }

    const searches = response.data?.usage?.server_tool_use?.web_search_requests || 0

    return {
      success: true,
      results: Array.isArray(parsed.results) ? parsed.results : [],
      searches,
      usage:   response.data?.usage || null,
    }
  } catch (err) {
    if (err instanceof HttpsError) throw err
    console.error('Error lookupMarketPrices:', err.response?.data || err.message)
    throw new HttpsError('internal', err.response?.data?.error?.message || err.message)
  }
})

// ─── Función 3: Importar factura ──────────────────────────────────────────────
exports.importarFactura = onCall(callOpts, async (request) => {
  requireAdmin(request)
  const { rcvDocId, items, confirmar } = request.data
  if (!rcvDocId) throw new HttpsError('invalid-argument', 'Se requiere el ID del documento RCV')

  try {
    const rcvSnap = await db.collection('rcv_imports').doc(rcvDocId).get()
    if (!rcvSnap.exists) throw new HttpsError('not-found', 'Documento RCV no encontrado')
    const rcvDoc = rcvSnap.data()

    // Pasar los ítems al formato de compras y cruzarlos con el inventario
    const exento = Number(rcvDoc.tipo) === 34
    const purchaseItems = (items || rcvDoc.items || []).map((i) => toPurchaseItem(i, { exento }))
    for (const item of purchaseItems) {
      if (item.productId) continue
      const existing = await db.collection('products')
        .where('name', '==', item.name).limit(1).get()
      if (!existing.empty) {
        item.productId = existing.docs[0].id
        item.isNew     = false
      }
    }

    // Todo en un solo batch: o queda la compra con su stock, o no queda nada
    const batch       = db.batch()
    const now         = admin.firestore.FieldValue.serverTimestamp()
    const purchaseRef = db.collection('purchases').doc()
    batch.set(purchaseRef, {
      supplier:     rcvDoc.razonSocial,
      supplierRut:  rcvDoc.rutEmisor,
      folio:        rcvDoc.folio,
      fechaEmision: rcvDoc.fechaEmision,
      notes:        `Importado desde RCV · Folio ${rcvDoc.folio}`,
      items:        purchaseItems,
      total:        rcvDoc.montoTotal,
      montoNeto:    rcvDoc.montoNeto,
      montoIva:     rcvDoc.montoIva,
      status:       confirmar ? 'recibido' : 'pendiente',
      origenRCV:    true,
      rcvDocId,
      receivedAt:   confirmar ? now : null,
      createdAt:    now,
    })

    if (confirmar) {
      const creados = new Map() // nombre → ref, por si viene repetido en la factura
      for (const item of purchaseItems) {
        const ref = item.productId
          ? db.collection('products').doc(item.productId)
          : creados.get(item.name)
        if (ref) {
          batch.update(ref, {
            stock: admin.firestore.FieldValue.increment(item.qty),
            ...(item.unitCost > 0
              ? { cost: item.unitCost, costNeto: item.costNeto, costUpdatedAt: now }
              : {}),
          })
        } else {
          const nuevo = db.collection('products').doc()
          creados.set(item.name, nuevo)
          batch.set(nuevo, {
            name:      item.name,
            barcode:   item.barcode,
            price:     0,
            cost:      item.unitCost,
            costNeto:  item.costNeto,
            stock:     item.qty,
            minStock:  item.minStock,
            unit:      item.unit,
            category:  item.category,
            createdAt: now,
          })
        }
      }
    }

    batch.update(rcvSnap.ref, {
      importado:   true,
      importadoAt: now,
      purchaseId:  purchaseRef.id,
    })
    await batch.commit()

    return { success: true, purchaseId: purchaseRef.id }
  } catch (err) {
    if (err instanceof HttpsError) throw err
    console.error('Error importarFactura:', err.message)
    throw new HttpsError('internal', err.message)
  }
})

// ─── Función 6: Sugerir publicaciones para redes sociales ─────────────────────
// Lee inventario y ventas, le pide ideas a la IA y las deja guardadas como
// propuestas. No publica nada: eso lo decide una persona desde Marketing.
exports.suggestPosts = onCall(
  { ...callOpts, timeoutSeconds: 300, memory: '512MiB' },
  async (request) => {
  requireAdmin(request)

  const count = Math.min(Math.max(Math.round(Number(request.data?.count)) || 3, 1), 5)
  const focus = String(request.data?.focus || '').trim().slice(0, 300)
  const offer = String(request.data?.offer || '').trim().slice(0, 500)
  const { goal, format } = request.data || {}
  const campaigns = marketing.cleanCampaigns(request.data?.campaigns)

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    throw new HttpsError('failed-precondition', 'Falta configurar ANTHROPIC_API_KEY en las Cloud Functions')
  }

  try {
    const since = Timestamp.fromMillis(Date.now() - marketing.DAYS * 86400000)
    const posts = db.collection('marketing_posts')
    const [products, sales, recent, config] = await Promise.all([
      db.collection('products').get(),
      db.collection('sales').where('createdAt', '>=', since).select('items', 'status').get(),
      posts.orderBy('createdAt', 'desc').limit(40).get(),
      db.doc('config/marketing').get(),
    ])
    const candidates = marketing.pickCandidates(
      products.docs.map((d) => ({ ...d.data(), id: d.id })),
      sales.docs.map((d) => d.data()),
      marketing.searchGroups(campaigns, focus),
    )
    const business = marketing.businessText(config.data())

    const response = await axios.post(
      'https://api.anthropic.com/v1/messages',
      {
        model:         AI_MODEL,
        max_tokens:    24000,
        system:        marketing.MARKETING_PROMPT,
        output_config: { format: { type: 'json_schema', schema: marketing.POSTS_SCHEMA } },
        messages: [{ role: 'user', content: marketing.buildMessage({
          candidates, campaigns, focus, offer, business, goal, format, count,
          recent: recent.docs.map((d) => d.data()),
          today:  new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago', dateStyle: 'full' }),
        }) }],
      },
      {
        headers: {
          'x-api-key':         apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type':      'application/json',
        },
        timeout: 240000,
      }
    )

    if (response.data?.stop_reason !== 'end_turn') {
      console.error('suggestPosts incompleto:', response.data?.stop_reason)
      throw new HttpsError('internal', 'La IA no terminó la respuesta. Intenta de nuevo.')
    }
    const raw = (response.data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      console.error('Respuesta no-JSON en suggestPosts:', raw.slice(0, 500))
      throw new HttpsError('internal', 'La IA no devolvió un formato válido. Intenta de nuevo.')
    }

    const accepted = marketing.acceptPosts(parsed.posts, {
      candidates, count, source: [focus, offer, business].join('\n'),
    })
    if (accepted.length === 0) {
      throw new HttpsError('internal', 'Ninguna idea pasó la revisión de productos, precios y promesas. Intenta de nuevo.')
    }

    const batch = db.batch()
    accepted.forEach((p) => batch.set(posts.doc(), {
      ...p,
      status:    'propuesto',
      focus:     focus || null,
      offer:     offer || null,
      createdBy: request.auth.uid,
      createdAt: FieldValue.serverTimestamp(),
    }))
    await batch.commit()
    return { created: accepted.length, requested: count }
  } catch (err) {
    if (err instanceof HttpsError) throw err
    console.error('Error suggestPosts:', err.response?.data || err.message)
    throw new HttpsError('internal', err.response?.data?.error?.message || err.message)
  }
})

// ─── Función 7: Crear una foto con IA para una publicación ────────────────────
// Usa Gemini en Vertex AI con la identidad del propio proyecto: no hay clave
// que guardar, pero el proyecto debe tener activada la API de Vertex AI.
//
// OJO con el costo: cada foto cuesta cerca de USD 0,07. No se guarda en el
// servidor, así que volver a pedirla se cobra de nuevo.
const IMAGE_MODEL = 'gemini-3.1-flash-image'

exports.generatePostPhoto = onCall(
  { ...callOpts, timeoutSeconds: 180, memory: '512MiB' },
  async (request) => {
  requireAdmin(request)

  const description = String(request.data?.description || '').trim().slice(0, 600)
  if (!description) throw new HttpsError('invalid-argument', 'Describe la foto que quieres')

  try {
    const { access_token: token } = await admin.credential.applicationDefault().getAccessToken()
    const { data } = await axios.post(
      `https://aiplatform.googleapis.com/v1/projects/${process.env.GCLOUD_PROJECT}/locations/global/publishers/google/models/${IMAGE_MODEL}:generateContent`,
      {
        contents: [{ role: 'user', parts: [{ text: marketing.photoPrompt(description, request.data) }] }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: { aspectRatio: ['1:1', '9:16'].includes(request.data?.aspect) ? request.data.aspect : '4:5' },
        },
      },
      { headers: { Authorization: `Bearer ${token}` }, timeout: 150000 }
    )
    const image = marketing.pickImage(data)
    if (!image) {
      console.error('generatePostPhoto sin imagen:', data?.candidates?.[0]?.finishReason, data?.promptFeedback)
      throw new HttpsError('failed-precondition', 'La IA no entregó una foto. Prueba con otra descripción.')
    }
    return image
  } catch (err) {
    if (err instanceof HttpsError) throw err
    const status = err.response?.status
    console.error('Error generatePostPhoto:', err.response?.data || err.message)
    if (status === 403) {
      throw new HttpsError('failed-precondition', 'Falta activar Vertex AI en Google Cloud, o darle permiso a las funciones para usarlo.')
    }
    if (status === 429) {
      throw new HttpsError('resource-exhausted', 'Se alcanzó el límite de fotos por ahora. Espera un minuto e intenta de nuevo.')
    }
    throw new HttpsError('internal', err.response?.data?.error?.message || err.message)
  }
})
