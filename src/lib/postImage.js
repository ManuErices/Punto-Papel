import { fmt } from './format'

// Dibuja la imagen de una publicación con los colores del logo. Se arma en el
// navegador: la foto que se elija no se sube a ninguna parte.

export const IMAGE_STYLES = {
  azul:    { label: 'Azul',    bg: '#003F7F', deco: '#0A549F', text: '#FFFFFF', accent: '#FFB020' },
  naranja: { label: 'Naranja', bg: '#FF6419', deco: '#FF7F3F', text: '#FFFFFF', accent: '#003F7F' },
  claro:   { label: 'Claro',   bg: '#FFF6EA', deco: '#FFE6C7', text: '#003F7F', accent: '#FF6419' },
}

const FONT = 'Inter, system-ui, sans-serif'
const MAX_ROWS = 4
const MAX_ROWS_PHOTO = 3 // la foto le quita espacio al título

// Historias y reels van verticales; arriba y abajo Instagram tapa con botones
export const isVertical = (format) => format === 'historia' || format === 'reel'
const sizeFor = (format) => isVertical(format)
  ? { w: 1080, h: 1920, top: 250, bottom: 300 }
  : { w: 1080, h: 1350, top: 70, bottom: 70 }

export const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error('No se pudo abrir la imagen'))
  img.src = src
})

const wrap = (ctx, text, maxWidth) => {
  const lines = []
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1]
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= maxWidth) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

// La letra más grande con la que el texto cabe en el espacio disponible
function fitText(ctx, text, { maxWidth, maxHeight, max, min }) {
  for (let size = max; ; size -= 4) {
    ctx.font = `800 ${size}px ${FONT}`
    const lines = wrap(ctx, text, maxWidth)
    const fits  = lines.length * size * 1.12 <= maxHeight && lines.every((l) => ctx.measureText(l).width <= maxWidth)
    if (fits || size <= min) return { size, lines }
  }
}

function ellipsis(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text
  let t = text
  while (t && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

const box = (ctx, x, y, w, h, r, color) => {
  ctx.fillStyle = color
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill()
}

const circle = (ctx, x, y, r, color) => {
  ctx.fillStyle = color
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
}

// La estrella de cuatro puntas del logo
function star(ctx, x, y, r, color) {
  ctx.fillStyle = color
  ctx.beginPath(); ctx.moveTo(x, y - r)
  for (const [px, py] of [[x + r, y], [x, y + r], [x - r, y], [x, y - r]]) ctx.quadraticCurveTo(x, y, px, py)
  ctx.fill()
}

// Recorta la foto para llenar el espacio sin deformarla
function cover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height)
  const sw = w / scale, sh = h / scale
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

export function drawPost(canvas, { text, format, products, style, photo, logo }) {
  const { w, h, top, bottom } = sizeFor(format)
  const colors = IMAGE_STYLES[style] || IMAGE_STYLES.azul
  const pad    = 70
  const inner  = w - pad * 2
  const rows   = products.slice(0, photo ? MAX_ROWS_PHOTO : MAX_ROWS)
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.textBaseline = 'middle'

  ctx.fillStyle = colors.bg
  ctx.fillRect(0, 0, w, h)
  const photoH = photo ? Math.round(h * (rows.length > 2 ? 0.42 : 0.5)) : 0
  if (photo) {
    cover(ctx, photo, 0, 0, w, photoH)
  } else {
    circle(ctx, w - 40, 120, 330, colors.deco)
    circle(ctx, 30, h - 90, 260, colors.deco)
  }

  // Logo siempre sobre blanco, para que se lea en cualquier fondo
  const logoW = 400, logoH = logoW * logo.height / logo.width
  box(ctx, pad, top, logoW + 60, logoH + 40, 32, '#FFFFFF')
  ctx.drawImage(logo, pad + 30, top + 20, logoW, logoH)
  if (!photo) star(ctx, w - 170, top + 80, 62, colors.accent)

  // De abajo hacia arriba: pie, productos y el título en lo que queda
  const footerY = h - bottom - 20
  ctx.font = `600 34px ${FONT}`
  ctx.fillStyle = colors.text
  ctx.textAlign = 'center'
  ctx.fillText('Punto & Papel · San Fernando', w / 2, footerY)
  ctx.textAlign = 'left'

  const rowH = 96, gap = 16
  const rowsTop = footerY - 60 - rows.length * (rowH + gap)
  rows.forEach((p, i) => {
    const y = rowsTop + i * (rowH + gap)
    box(ctx, pad, y, inner, rowH, 28, '#FFFFFF')
    const price = fmt(p.price)
    ctx.font = `800 42px ${FONT}`
    const priceW = ctx.measureText(price).width + 48
    box(ctx, w - pad - priceW - 14, y + 14, priceW, rowH - 28, 20, '#FF6419')
    ctx.fillStyle = '#FFFFFF'
    ctx.fillText(price, w - pad - priceW + 10, y + rowH / 2 + 2)
    ctx.font = `600 36px ${FONT}`
    ctx.fillStyle = '#003F7F'
    ctx.fillText(ellipsis(ctx, p.name, inner - priceW - 74), pad + 32, y + rowH / 2 + 2)
  })

  const titleTop = Math.max(photoH, top + logoH + 40) + 45
  const space    = rowsTop - 40 - titleTop
  const { size, lines } = fitText(ctx, text, { maxWidth: inner, maxHeight: space, max: photo ? 96 : 136, min: 40 })
  const lineH = size * 1.12
  let y = titleTop + (space - lines.length * lineH) / 2 + lineH / 2
  ctx.fillStyle = colors.text
  lines.forEach((l) => { ctx.fillText(l, pad, y); y += lineH })
}
