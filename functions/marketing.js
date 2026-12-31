// Lógica de las sugerencias de publicaciones: qué productos conviene mostrar,
// qué se le pide a la IA y qué se acepta de su respuesta. No toca Firebase ni
// la red, para poder probarla sola.

const DAYS = 30 // ventas que se miran
const PER_GROUP = 15

const FORMATS = ['publicacion', 'carrusel', 'historia', 'reel']

const MARKETING_PROMPT = `Eres el encargado de redes sociales de Punto & Papel, una librería y centro de impresiones de San Fernando, Chile.

Propones publicaciones para Instagram y Facebook. Una persona las revisa y las publica a mano.

Objetivo: que alguien que va pasando el dedo se detenga, siga la cuenta y escriba para preguntar. Se logra siendo útil y cercano, no gritando ofertas.

Voz de la marca: la de una librera que sabe de lo suyo y te da el dato. Español de Chile, de tú, frases cortas, sin modismos forzados ni frases hechas de publicidad ("no te lo pierdas", "los mejores precios", "todo lo que necesitas").

Cómo se construye cada publicación:
- Parte de una situación real que la gente reconozca (la lista de útiles a última hora, el trabajo que hay que entregar mañana, el cuaderno que se desarma en junio) y muestra cómo se resuelve.
- "caption": la primera línea tiene que dar ganas de abrir el resto, porque es lo único que se ve antes de "más". Luego 2 o 3 líneas con un consejo o dato que sirva aunque no compren. Cierra con una pregunta fácil de responder o una invitación a escribir por mensaje. Máximo 80 palabras, separadas en párrafos cortos, con 1 a 3 emojis. Sin hashtags.
- "imageText": el titular de la imagen, de 2 a 4 palabras, porque va en letras enormes. Corto y con fuerza. Bien: "Vuelta a clases", "¿Entregas mañana?", "Pinta sin miedo". Mal: "Arte para el cole", "Todo para tu proyecto". Sin emojis ni hashtags.
- "imageSub": la bajada, de 2 a 5 palabras, que completa el titular sin repetirlo. Ejemplo: titular "¿Entregas mañana?", bajada "Imprime y anilla aquí".
- "visual": la foto que acompaña. Una sola idea simple, con 1 a 4 objetos y su disposición ("tres témperas abiertas con un pincel cruzado encima"). Sin carteles, textos, letras, personas, ni descripciones de video.
- Entre las publicaciones que propongas, varía el enfoque: un consejo, una situación cotidiana, un producto protagonista, un servicio.

Reglas:
- Usa solo productos de la lista, y pon sus id exactos en "productIds" (máximo 5 por publicación). No atribuyas a un producto marcas, características o usos que su nombre no indique.
- Una publicación sobre los servicios de impresión, fotocopias o anillado lleva "productIds" vacío. Las demás llevan al menos un producto.
- No escribas precios ni montos en ningún campo: el sistema agrega el precio vigente del inventario.
- No ofrezcas descuentos, promociones, regalos, sorteos, despacho, reservas, plazos de entrega, horarios, dirección ni teléfono, salvo que el encargo del administrador lo diga.
- Ten en cuenta la fecha y lo que se acerca en Chile (vuelta a clases, feriados, celebraciones), solo si calza con los productos.
- No repitas las ideas de las publicaciones recientes.
- "title": nombre corto de la idea, para uso interno. "hashtags": entre 3 y 8, sin el signo #. "reason": una frase que explique por qué conviene, según los datos recibidos.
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
        required: ['title', 'caption', 'imageText', 'imageSub', 'hashtags', 'format', 'visual', 'reason', 'productIds'],
        properties: {
          title: text, caption: text, imageText: text, imageSub: text, visual: text, reason: text,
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

const AMOUNT = /\$\s*\d[\d.]*|\b\d[\d.]*\s*(?:pesos|clp|lucas?)\b|\d+\s*%/gi
const amounts = (s) => (String(s).match(AMOUNT) || []).map((m) => m.replace(/\D/g, ''))

// Se descarta lo que nombre productos que no se le pasaron o traiga montos o porcentajes que
// el administrador no escribió en su encargo: ahí la IA los estaría inventando
function acceptPosts(posts, { candidates, focus = '', count }) {
  const known = new Set(candidates.map((p) => p.id))
  const allowed = new Set(amounts(focus))
  const str = (v, max) => String(v ?? '').trim().slice(0, max)
  return (Array.isArray(posts) ? posts : []).flatMap((p) => {
    const post = {
      title:      str(p?.title, 120),
      caption:    str(p?.caption, 2000),
      imageText:  str(p?.imageText, 60),
      imageSub:   str(p?.imageSub, 45),
      visual:     str(p?.visual, 600),
      reason:     str(p?.reason, 400),
      format:     FORMATS.includes(p?.format) ? p.format : 'publicacion',
      hashtags:   (Array.isArray(p?.hashtags) ? p.hashtags : [])
        .map((h) => String(h).replace(/[#\s]/g, '')).filter(Boolean).slice(0, 8),
      productIds: [...new Set(Array.isArray(p?.productIds) ? p.productIds : [])],
    }
    if (!post.title || !post.caption) return []
    if (post.productIds.some((id) => !known.has(id))) return []
    if (amounts(`${post.title}\n${post.caption}\n${post.imageText}\n${post.imageSub}\n${post.visual}`).some((a) => !allowed.has(a))) return []
    return [post]
  }).slice(0, count)
}

// La foto ocupa toda la imagen y encima van los textos, que pone la app
// (src/lib/postImage.js). Por eso cada diseño pide su propia puesta en escena,
// siempre con el producto en la franja del medio y sin nada escrito.
const PHOTO_COLORS = {
  azul:     { name: 'azul', dark: 'azul noche casi negro', light: 'azul claro' },
  naranja:  { name: 'naranja vivo', dark: 'marrón muy oscuro casi negro', light: 'naranja claro' },
  turquesa: { name: 'turquesa', dark: 'verde azulado casi negro', light: 'turquesa claro' },
}
const SCENES = {
  impacto: (c) => `fondo ${c.dark}, con un resplandor ${c.name} intenso detrás de los productos y bruma suave; luz de contorno marcada, reflejos y sombras dramáticas; superficie oscura con leve reflejo`,
  vitrina: (c) => `fondo de estudio liso ${c.name} con degradado radial, más claro detrás del producto y más oscuro en los bordes; los productos sobre un podio cilíndrico bajo de color ${c.light}; luz de estudio limpia y sombras suaves`,
  tono:    (c) => `todo en un mismo color ${c.name}, tono sobre tono: fondo con sombras suaves y luz de ventana; los productos, también en tonos ${c.name}, flotan inclinados en el aire con una sombra difusa detrás`,
}

const photoPrompt = (description, { template, color } = {}) => {
  const c = PHOTO_COLORS[color] || PHOTO_COLORS.azul
  const scene = SCENES[template] || SCENES.impacto
  return `Fotografía publicitaria hiperrealista de producto, calidad de campaña, para el Instagram de una papelería moderna.

Protagonista: ${description}

Escena: ${scene(c)}.

Composición vertical: los productos, muy grandes, ocupan todo el ancho en la franja central, entre el 42 % y el 78 % de la altura. El 40 % de arriba queda vacío, solo fondo; el 20 % de abajo también queda vacío.

Sin ningún texto: ni letras, números, etiquetas escritas, carteles, logos o marcas, aunque la descripción los mencione. Envases y tapas lisos. Sin locales, estanterías ni vitrinas. Sin personas; si la escena necesita manos, solo manos.`
}

// La imagen de la respuesta de Gemini, o null si no vino ninguna
const pickImage = (data) => {
  const part = (data?.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data && !p.thought)
  return part ? { data: part.inlineData.data, mimeType: part.inlineData.mimeType || 'image/png' } : null
}

module.exports = { photoPrompt, pickImage, DAYS, MARKETING_PROMPT, POSTS_SCHEMA, pickCandidates, buildMessage, acceptPosts }
