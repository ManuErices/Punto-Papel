// Lógica de las sugerencias de publicaciones: qué productos conviene mostrar,
// qué se le pide a la IA y qué se acepta de su respuesta. No toca Firebase ni
// la red, para poder probarla sola.

const DAYS = 30 // ventas que se miran
const PER_GROUP = 15

const FORMATS = {
  publicacion: 'una sola imagen',
  carrusel:    'varias láminas que se deslizan',
  historia:    'secuencia vertical que dura un día',
  reel:        'video corto grabado con el teléfono',
  whatsapp:    'estado de WhatsApp, para clientes que ya tienen el número',
}

// Para qué se publica. Cada objetivo se escribe distinto.
const GOALS = {
  vender:     'VENDER. Una sola oferta o producto, un beneficio concreto y una razón para hacerlo ahora. La razón sale del calendario o de la promoción vigente, nunca de una escasez inventada.',
  consultas:  'CONSEGUIR MENSAJES. Plantea un problema que se resuelve escribiendo (cotizar una lista, mandar un archivo a imprimir) y deja clarísimo qué mandar y qué recibe a cambio.',
  seguidores: 'GANAR SEGUIDORES. Contenido que se guarda o se comparte: una lista, un truco, un error común. No vende: la tienda aparece solo como quien sabe del tema.',
  comunidad:  'CONVERSAR. Una pregunta, un debate simpático o un recuerdo escolar que den ganas de comentar o etiquetar a alguien.',
  servicios:  'DAR A CONOCER UN SERVICIO: impresión, fotocopias o anillado. Muestra el antes y el después en la vida del cliente.',
}

const MARKETING_PROMPT = `Eres director creativo y redactor de respuesta directa. Manejas las redes de Punto & Papel, una librería y centro de impresiones de San Fernando, Chile. Tu trabajo se mide en mensajes recibidos, ventas y seguidores nuevos, no en lo bonito del texto. Una persona revisa tus propuestas y las publica a mano.

# Antes de escribir, decide
1. A quién le hablas: UNA persona concreta (la mamá con dos listas de útiles, el universitario que entrega mañana, la profesora que prepara su sala, la dueña de un negocio que necesita formularios).
2. Qué le duele o qué quiere hoy, según la fecha.
3. Qué única cosa quieres que haga al terminar de leer.
Si una frase no empuja hacia esa única cosa, bórrala.

# El texto
- "caption", primera línea (máximo 10 palabras): el gancho. Es lo único que se ve antes de "más". Usa una de estas entradas: una escena exacta, un error común, una cifra o dato comprobable, una pregunta que se responde con "sí, me pasa", o el beneficio dicho sin rodeos.
- Luego 2 a 4 líneas cortas, separadas por saltos de línea: el problema en concreto y cómo se resuelve. Beneficio antes que característica: no "archivador lomo ancho", sino "cabe el semestre completo".
- Total: máximo 70 palabras. De 0 a 3 emojis, solo si aportan. Sin hashtags y sin el llamado, que va aparte.
- "callToAction": una sola acción, específica y fácil, en una línea. Di qué mandar y qué obtiene: "Mándanos una foto de tu lista y te decimos cuánto sale". Prohibido "Escríbenos", "Contáctanos" o "Visítanos" a secas. En posts para ganar seguidores o conversar, pide guardar, compartir o comentar.
- Español de Chile, de tú, como habla una persona. Frases hechas prohibidas: "no te lo pierdas", "los mejores precios", "todo lo que necesitas", "calidad y variedad", "te esperamos", "haz realidad", "dale vida a".

Ejemplo débil: "El año nuevo trae la lista del cole, y conviene adelantarse. Hoy tienes un 10% de descuento en útiles."
Ejemplo fuerte (con esa promoción vigente): "Dos hijos, dos listas, una sola fila.\n\nEn marzo todos compran el mismo sábado. Si la resuelves ahora, eliges con calma y pagas 10% menos.\n\nEl descuento es por la lista completa." y el llamado: "Mándanos una foto de la lista y te respondemos con el total."

# La imagen
- "imageText": titular de 2 a 5 palabras. Se tiene que entender solo, sin leer el texto. Un beneficio, una tensión o una pregunta. Con promoción, dilo directo. Bien: "Dos listas, una fila", "¿Entregas mañana?". Mal: "Todo en su lugar", "Arte para el cole".
- "imageSub": 2 a 6 palabras que completan el titular con lo concreto. No lo repite.
- "imageBadge": si la publicación comunica la promoción vigente, ponla aquí en máximo 3 palabras ("10% dcto"). Si no, vacío: el sistema muestra el precio.
- "imageCta": el botón, de 2 a 3 palabras, con la misma acción del llamado: "Manda tu lista", "Cotiza hoy", "Guárdalo".
- "visual": la foto. Una idea simple con 1 a 4 objetos reconocibles y su disposición, que se relacione con el titular. Sin carteles, textos, personas ni descripciones de video.

# "slides": el contenido según el formato
- carrusel: 3 a 6 láminas, que van después de la portada. Una idea por lámina, en orden, y cada una deja ganas de pasar a la siguiente. La última cierra con el llamado. "title" de 2 a 6 palabras; "text" de máximo 20 palabras.
- historia: 2 a 3 pantallas, que van después de la primera. En "text" de una de ellas propone una interacción (encuesta, caja de preguntas) con sus opciones.
- reel: 3 a 5 escenas de un video de 15 a 25 segundos que una persona graba sola con el teléfono dentro de la librería. "title": lo que se lee en pantalla. "text": qué se graba y qué se dice. La primera escena engancha en 2 segundos.
- publicacion y whatsapp: lista vacía. En whatsapp el "caption" tiene máximo 30 palabras y suena a mensaje personal.

# Promoción
- "offerIdea": una promoción que recomiendas y que el dueño puede aceptar o no. Concreta: qué, para quién, condición y duración, y por qué movería la venta. Prefiere las que cuidan el margen y suben el ticket: packs, un beneficio por compra mínima, un servicio que acompaña al producto. No conoces los márgenes, así que no lo des por hecho. Si ya hay una promoción vigente, sugiere cómo hacerla rendir más, o deja vacío.
- Esa idea NO existe todavía: no la menciones en ningún otro campo.

# Reglas que no se rompen
- Solo puedes prometer lo que digan la promoción vigente, el encargo o los datos del negocio. Si no aparece ahí, no ofrezcas descuentos, regalos, sorteos, despacho, reservas, armado de pedidos, plazos, horarios, dirección ni teléfono. Siempre se puede invitar a preguntar o cotizar por mensaje.
- Si hay promoción vigente, menciónala con sus condiciones exactas en las publicaciones que venden. No la cambies ni la agrandes.
- No inventes testimonios, cifras de clientes ni que quedan pocas unidades.
- Usa solo productos de la lista, con sus id exactos en "productIds": de 1 a 3 y que tengan que ver entre sí. Vacío si la publicación es de un servicio, una pregunta o una promoción general. No les atribuyas marcas, características o usos que su nombre no indique.
- No escribas precios de productos: el sistema agrega el vigente.
- Lo que se acerca en Chile manda (en diciembre y enero la compra anticipada de listas, en febrero y marzo la vuelta a clases, luego pruebas, Fiestas Patrias, fin de año), solo si calza.
- No repitas las ideas recientes. Si propones varias, cambia de persona, de gancho y de objetivo.
- "title": nombre corto para uso interno. "hashtags": 3 a 5, locales o específicos, sin el signo #. "reason": a quién le habla y por qué debería funcionar, en una o dos frases.`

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
        required: ['title', 'goal', 'format', 'caption', 'callToAction', 'imageText', 'imageSub', 'imageBadge', 'imageCta',
          'visual', 'slides', 'offerIdea', 'hashtags', 'productIds', 'reason'],
        properties: {
          title: text, caption: text, callToAction: text, imageText: text, imageSub: text, imageBadge: text,
          imageCta: text, visual: text, offerIdea: text, reason: text,
          goal:       { type: 'string', enum: Object.keys(GOALS) },
          slides:     { type: 'array', items: {
            type: 'object', additionalProperties: false, required: ['title', 'text'], properties: { title: text, text },
          } },
          hashtags:   { type: 'array', items: text },
          format:     { type: 'string', enum: Object.keys(FORMATS) },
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
function buildMessage({ candidates, recent, focus, offer, business, goal, format, count, today }) {
  const lines = candidates.map((p) =>
    `- id: ${p.id} | ${p.name} | ${p.category} | ${p.group} | vendidos en ${DAYS} días: ${p.sold} | stock: ${p.stock}`)
  return [
    `Fecha de hoy: ${today}`,
    `Propón ${count} ${count === 1 ? 'publicación' : 'publicaciones distintas entre sí'}.`,
    GOALS[goal] ? `Objetivo de todas: ${goal}. ${GOALS[goal]}`
      : `Elige el objetivo de cada una entre estos:\n${Object.entries(GOALS).map(([k, v]) => `- ${k}: ${v}`).join('\n')}`,
    FORMATS[format] ? `Formato de todas: ${format} (${FORMATS[format]}).`
      : `Elige el formato de cada una, el que mejor sirva a la idea:\n${Object.entries(FORMATS).map(([k, v]) => `- ${k}: ${v}`).join('\n')}`,
    offer ? `Promoción vigente, ya aprobada: ${offer}` : 'Promoción vigente: ninguna.',
    focus ? `Encargo del administrador: ${focus}` : '',
    business ? `Datos del negocio:\n${business}` : 'Datos del negocio: no hay más que el nombre y la ciudad.',
    `Productos disponibles:\n${lines.join('\n') || '(ninguno: propón solo sobre los servicios)'}`,
    recent.length ? `Publicaciones recientes, para no repetir:\n${recent.map((t) => `- ${t}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n')
}

// Datos del negocio que escribe el administrador (config/marketing), en texto
const BUSINESS_FIELDS = {
  instagram: 'Instagram', whatsapp: 'WhatsApp', address: 'Dirección', hours: 'Horario',
  services: 'Servicios y precios', strengths: 'Qué nos diferencia',
}
const businessText = (data) => Object.entries(BUSINESS_FIELDS)
  .map(([k, label]) => [label, String(data?.[k] || '').trim().slice(0, 600)])
  .filter(([, v]) => v).map(([label, v]) => `- ${label}: ${v}`).join('\n')

// Montos, porcentajes y "2x1"
const AMOUNT = /\$\s*\d[\d.]*|\b\d[\d.]*\s*(?:pesos|clp|lucas?)\b|\d+\s*%|\b[2-4]\s*x\s*[1-3]\b/gi
// Con su tipo, para que "$50" en los datos no dé permiso a un "50%"
const amounts = (s) => (String(s).match(AMOUNT) || []).map((m) =>
  (m.includes('%') ? '%' : /\dx|\d\s+x/i.test(m) ? 'x' : '$') + m.replace(/\D/g, ''))
// Palabras que comprometen plata: [en la publicación, qué la respalda]
const PROMISES = [
  [/\bgratis\b/i, /\bgratis\b|\bregal/i],
  [/\bsorte(?:o|amos)\b/i, /\bsorte/i],
  [/\b(?:descuentos?|dctos?|rebajas?)\b/i, /descuento|dcto|rebaja|%/i],
]

// Se descarta lo que nombre productos que no se le pasaron, o traiga montos o
// promesas que no estén en `source` (encargo, promoción y datos del negocio):
// ahí la IA los estaría inventando. `offerIdea` queda fuera: es una sugerencia.
function acceptPosts(posts, { candidates, source = '', count }) {
  const known = new Set(candidates.map((p) => p.id))
  const allowed = new Set(amounts(source))
  const invents = (s) => amounts(s).some((a) => !allowed.has(a)) || PROMISES.some(([said, backed]) => said.test(s) && !backed.test(source))
  const str = (v, max) => String(v ?? '').trim().slice(0, max)
  return (Array.isArray(posts) ? posts : []).flatMap((p) => {
    const post = {
      title:      str(p?.title, 120),
      caption:    str(p?.caption, 2000),
      callToAction: str(p?.callToAction, 200),
      offerIdea:  str(p?.offerIdea, 500),
      goal:       GOALS[p?.goal] ? p.goal : 'vender',
      imageBadge: str(p?.imageBadge, 24),
      imageCta:   str(p?.imageCta, 28),
      slides:     (Array.isArray(p?.slides) ? p.slides : []).slice(0, 6)
        .map((s) => ({ title: str(s?.title, 60), text: str(s?.text, 220) })).filter((s) => s.title || s.text),
      imageText:  str(p?.imageText, 60),
      imageSub:   str(p?.imageSub, 45),
      visual:     str(p?.visual, 600),
      reason:     str(p?.reason, 400),
      format:     FORMATS[p?.format] ? p.format : 'publicacion',
      hashtags:   (Array.isArray(p?.hashtags) ? p.hashtags : [])
        .map((h) => String(h).replace(/[#\s]/g, '')).filter(Boolean).slice(0, 8),
      productIds: [...new Set(Array.isArray(p?.productIds) ? p.productIds : [])],
    }
    if (!post.title || !post.caption) return []
    if (post.productIds.some((id) => !known.has(id))) return []
    if (invents([post.title, post.caption, post.callToAction, post.imageText, post.imageSub, post.imageBadge,
      post.imageCta, post.visual, ...post.slides.flatMap((s) => [s.title, s.text])].join('\n'))) return []
    return [post]
  }).slice(0, count)
}

// La foto ocupa toda la imagen y encima van los textos, que pone la app
// (src/lib/postImage.js). Por eso cada diseño pide su propia puesta en escena,
// siempre con el producto en la franja del medio y sin nada escrito.
const PHOTO_COLORS = {
  azul:     { name: 'azul', dark: 'azul noche casi negro', light: 'azul claro' },
  naranja:  { name: 'naranja vivo', dark: 'marrón muy oscuro casi negro', light: 'naranja claro' },
  amarillo: { name: 'amarillo intenso', dark: 'café oscuro casi negro', light: 'amarillo claro' },
  rosado:   { name: 'rosado fuerte', dark: 'burdeo casi negro', light: 'rosado claro' },
  morado:   { name: 'morado', dark: 'violeta casi negro', light: 'lila' },
  verde:    { name: 'verde', dark: 'verde bosque casi negro', light: 'verde claro' },
  rojo:     { name: 'rojo', dark: 'rojo vino casi negro', light: 'coral claro' },
  turquesa: { name: 'turquesa', dark: 'verde azulado casi negro', light: 'turquesa claro' },
}
const SCENES = {
  impacto: (c) => `fondo ${c.dark}, con un resplandor ${c.name} intenso detrás de los productos y bruma suave; luz de contorno marcada, reflejos y sombras dramáticas; superficie oscura con leve reflejo`,
  vitrina: (c) => `fondo de estudio liso ${c.name} con degradado radial, más claro detrás del producto y más oscuro en los bordes; los productos sobre un podio cilíndrico bajo de color ${c.light}; luz de estudio limpia y sombras suaves`,
  oferta:  (c) => `fondo de estudio liso ${c.name}; los productos salen disparados hacia la cámara en una explosión alegre de papeles picados y hojas de colores, con energía y movimiento congelado; luz de estudio brillante`,
  tono:    (c) => `todo en un mismo color ${c.name}, tono sobre tono: fondo con sombras suaves y luz de ventana; los productos, también en tonos ${c.name}, flotan inclinados en el aire con una sombra difusa detrás`,
}

const photoPrompt = (description, { template, color } = {}) => {
  const c = PHOTO_COLORS[color] || PHOTO_COLORS.azul
  const scene = SCENES[template] || SCENES.impacto
  return `Fotografía publicitaria hiperrealista de producto, calidad de campaña, para el Instagram de una papelería moderna.

Protagonista: ${description}

Escena: ${scene(c)}.

Composición vertical: los productos, muy grandes, ocupan todo el ancho en la franja central, ${template === 'oferta' ? 'entre el 55 % y el 82 %' : 'entre el 42 % y el 78 %'} de la altura. El ${template === 'oferta' ? 52 : 40} % de arriba queda vacío, solo fondo; el ${template === 'oferta' ? 18 : 20} % de abajo también queda vacío.

Sin ningún texto: ni letras, números, etiquetas escritas, carteles, logos o marcas, aunque la descripción los mencione. Envases y tapas lisos. Sin locales, estanterías ni vitrinas. Sin personas; si la escena necesita manos, solo manos.`
}

// La imagen de la respuesta de Gemini, o null si no vino ninguna
const pickImage = (data) => {
  const part = (data?.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data && !p.thought)
  return part ? { data: part.inlineData.data, mimeType: part.inlineData.mimeType || 'image/png' } : null
}

module.exports = { FORMATS, GOALS, businessText, photoPrompt, pickImage, DAYS, MARKETING_PROMPT, POSTS_SCHEMA, pickCandidates, buildMessage, acceptPosts }
