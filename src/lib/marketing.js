import { fmt } from './format'
import { isLowStock } from '../firebase/products'

export const POST_FORMATS = {
  publicacion: 'Publicación', carrusel: 'Carrusel', historia: 'Historia', reel: 'Reel',
}

// Productos que se muestran con su precio de este momento
export const pricedProducts = (post, productsById) =>
  post.hidePrices ? [] : (post.productIds || []).map((id) => productsById.get(id)).filter((p) => p?.price > 0)

// Texto final para pegar en la red social, con los precios de este momento
export function postText(post, productsById) {
  const prices = pricedProducts(post, productsById)
    .map((p) => `• ${p.name}: ${fmt(p.price)}`)
  const tags = (post.hashtags || []).map((h) => `#${h}`).join(' ')
  return [post.caption, prices.join('\n'), tags].filter(Boolean).join('\n\n')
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
