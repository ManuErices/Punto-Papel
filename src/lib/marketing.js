import { fmt } from './format'
import { isLowStock } from '../firebase/products'

export const POST_FORMATS = {
  publicacion: 'Publicación', carrusel: 'Carrusel', historia: 'Historia', reel: 'Reel', whatsapp: 'Estado de WhatsApp',
}

export const POST_GOALS = {
  vender: 'Vender', consultas: 'Recibir mensajes', seguidores: 'Ganar seguidores',
  comunidad: 'Conversar', servicios: 'Mostrar un servicio',
}

// Las láminas que se dibujan después de la portada. Las de un reel son el
// guion del video, así que no llevan imagen.
export const imageSlides = (post) => (post.format === 'reel' ? [] : post.slides || [])

// Productos que se muestran con su precio de este momento
export const pricedProducts = (post, productsById) =>
  post.hidePrices ? [] : (post.productIds || []).map((id) => productsById.get(id)).filter((p) => p?.price > 0)

// "ACUARELA 12 ARTEL" → "Acuarela 12 Artel". Solo toca los nombres escritos
// enteros en mayúsculas, que en una publicación parecen un grito.
const niceName = (name) => name !== name.toUpperCase() ? name
  : name.toLowerCase().replace(/(^|\s)(\p{L})(?=\p{L}{2})/gu, (m, sp, c) => sp + c.toUpperCase())

// Texto final para pegar en la red social, con los precios de este momento
export function postText(post, productsById) {
  const prices = pricedProducts(post, productsById)
    .map((p) => `• ${niceName(p.name)}: ${fmt(p.price)}`)
  const tags = (post.hashtags || []).map((h) => `#${h}`).join(' ')
  // Con una promoción de por medio hay que aclarar que el precio es sin ella
  if (prices.length && post.offer) prices.unshift('Precios normales:')
  return [post.caption, prices.join('\n'), post.callToAction, tags].filter(Boolean).join('\n\n')
}

// Motivos para no publicar todavía
export function postWarnings(post, productsById) {
  return (post.productIds || []).flatMap((id) => {
    const p = productsById.get(id)
    if (!p) return ['Un producto de esta idea ya no está en el inventario']
    if (p.unit !== 'servicio' && (p.stock || 0) <= 0) return [`${p.name}: agotado`]
    if (isLowStock(p)) return [`${p.name}: quedan solo ${p.stock}`]
    return []
  })
}
