// Lógica de las sugerencias de publicaciones: qué productos conviene mostrar,
// qué se le pide a la IA y qué se acepta de su respuesta. No toca Firebase ni
// la red, para poder probarla sola.

const DAYS = 30 // ventas que se miran
const PER_GROUP = 15

const FORMATS = ['publicacion', 'carrusel', 'historia', 'reel']

const MARKETING_PROMPT = `Eres el encargado de redes sociales de Punto & Papel, una librería y centro de impresiones de San Fernando, Chile.

Propones publicaciones para Instagram y Facebook. Una persona las revisa y las publica a mano.

Tono: cercano, creativo, familiar y profesional. Español de Chile, de tú, sin modismos forzados.

Objetivos: que la gente visite el local, que se venda lo que hay en stock y que se conozcan los servicios de impresión, fotocopias y anillado.

Reglas:
- Usa solo productos de la lista, y pon sus id exactos en "productIds" (máximo 5 por publicación). No atribuyas a un producto marcas, características o usos que su nombre no indique.
- Una publicación sobre los servicios de impresión, fotocopias o anillado lleva "productIds" vacío. Las demás llevan al menos un producto.
- No escribas precios ni montos en ningún campo: el sistema agrega el precio vigente del inventario.
- No ofrezcas descuentos, promociones, regalos, sorteos, despacho, horarios, dirección ni teléfono, salvo que el encargo del administrador lo diga.
- Ten en cuenta la fecha y lo que se acerca en Chile (vuelta a clases, feriados, celebraciones), solo si calza con los productos.
- No repitas las ideas de las publicaciones recientes.
- "title": nombre corto de la idea, para uso interno. "caption": el texto listo para publicar, sin hashtags. "hashtags": entre 3 y 8, sin el signo #. "imageText": la frase grande de la imagen, de 3 a 8 palabras, sin emojis ni hashtags. "visual": qué foto o video tomar con el celular en el local. "reason": una frase que explique por qué conviene, según los datos recibidos.
- "format": publicacion, carrusel, historia o reel.`

const text = { type: 'string' }
const POSTS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['posts'],
  properties: {
    posts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'caption', 'imageText', 'hashtags', 'format', 'visual', 'reason', 'productIds'],
        properties: {
          title: text, caption: text, imageText: text, visual: text, reason: text,
          hashtags:   { type: 'array', items: text },
          format:     { type: 'string', enum: FORMATS },
          productIds: { type: 'array', items: text },
        },
      },
    },
  },
}

// Productos que vale la pena mostrar: con precio, que no se vendan a pérdida y
// con stock por sobre el mínimo (para no promocionar algo que se está acabando)
function pickCandidates(products, sales) {
  const sold = {}
  for (const s of sales) {
    if (s.status === 'void') continue
    for (const i of s.items || []) {
      if (!i.isService && i.productId) sold[i.productId] = (sold[i.productId] || 0) + (i.qty || 0)
    }
  }
  const ready = products
    .filter((p) => p.name && p.unit !== 'servicio' && p.price > 0 && p.price > (p.cost || 0) &&
      (p.stock || 0) > (p.minStock ?? 5))
    .map((p) => ({ id: p.id, name: p.name, category: p.category || 'Otros', stock: p.stock, price: p.price, sold: sold[p.id] || 0 }))

  const best = ready.filter((p) => p.sold > 0).sort((a, b) => b.sold - a.sold).slice(0, PER_GROUP)
  // Sin ventas en el período, partiendo por donde hay más plata detenida
  const still = ready.filter((p) => p.sold === 0)
    .sort((a, b) => b.stock * b.price - a.stock * a.price).slice(0, PER_GROUP)
  return [
    ...best.map((p) => ({ ...p, group: 'se vende bien' })),
    ...still.map((p) => ({ ...p, group: 'sin ventas en el período' })),
  ]
}

// Lo único que sale hacia la IA: nada de costos, clientes ni montos vendidos
function buildMessage({ candidates, recent, focus, count, today }) {
  const lines = candidates.map((p) =>
    `- id: ${p.id} | ${p.name} | ${p.category} | ${p.group} | vendidos en ${DAYS} días: ${p.sold} | stock: ${p.stock}`)
  return [
    `Fecha de hoy: ${today}`,
    `Propón ${count} publicaciones distintas entre sí.`,
    focus ? `Encargo del administrador: ${focus}` : '',
    `Productos disponibles:\n${lines.join('\n') || '(ninguno: propón solo sobre los servicios)'}`,
    recent.length ? `Publicaciones recientes, para no repetir:\n${recent.map((t) => `- ${t}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n')
}

const AMOUNT = /\$\s*\d[\d.]*|\b\d[\d.]*\s*(?:pesos|clp|lucas?)\b/gi
const amounts = (s) => (String(s).match(AMOUNT) || []).map((m) => m.replace(/\D/g, ''))

// Se descarta lo que nombre productos que no se le pasaron o traiga montos que
// el administrador no escribió en su encargo: ahí la IA los estaría inventando
function acceptPosts(posts, { candidates, focus = '', count }) {
  const known = new Set(candidates.map((p) => p.id))
  const allowed = new Set(amounts(focus))
  const str = (v, max) => String(v ?? '').trim().slice(0, max)
  return (Array.isArray(posts) ? posts : []).flatMap((p) => {
    const post = {
      title:      str(p?.title, 120),
      caption:    str(p?.caption, 2000),
      imageText:  str(p?.imageText, 90),
      visual:     str(p?.visual, 600),
      reason:     str(p?.reason, 400),
      format:     FORMATS.includes(p?.format) ? p.format : 'publicacion',
      hashtags:   (Array.isArray(p?.hashtags) ? p.hashtags : [])
        .map((h) => String(h).replace(/[#\s]/g, '')).filter(Boolean).slice(0, 8),
      productIds: [...new Set(Array.isArray(p?.productIds) ? p.productIds : [])],
    }
    if (!post.title || !post.caption) return []
    if (post.productIds.some((id) => !known.has(id))) return []
    if (amounts(`${post.title}\n${post.caption}\n${post.imageText}\n${post.visual}`).some((a) => !allowed.has(a))) return []
    return [post]
  }).slice(0, count)
}

// La foto va detrás del logo, la frase y los precios, que los pone la app: por
// eso no debe traer letras ni mostrar un producto como si fuera el que se vende
const photoPrompt = (description) => `Fotografía realista para las redes sociales de una librería de barrio en Chile.

Escena: ${description}

Condiciones: luz natural, colores vivos y ambiente cálido. El motivo principal al centro. Sin textos, letras, números, precios, logos ni marcas en ninguna parte. Productos genéricos, sin marcas reconocibles. Sin personas reconocibles: si hacen falta, solo manos.`

// La imagen de la respuesta de Gemini, o null si no vino ninguna
const pickImage = (data) => {
  const part = (data?.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data && !p.thought)
  return part ? { data: part.inlineData.data, mimeType: part.inlineData.mimeType || 'image/png' } : null
}

module.exports = { photoPrompt, pickImage, DAYS, MARKETING_PROMPT, POSTS_SCHEMA, pickCandidates, buildMessage, acceptPosts }
