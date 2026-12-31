import { fmt } from './format'

// Dibuja la imagen de una publicación. Todas comparten la misma composición,
// para que el perfil se vea como una sola marca: titular arriba sobre el color,
// foto a pantalla completa que se funde con él, sello de precio e invitación a
// escribir. Se arma en el navegador: la foto propia no se sube a ninguna parte.

export const IMAGE_STYLES = {
  azul:    { label: 'Azul',    bg: '#003F7F', text: '#FFFFFF', accent: '#FFB020', seal: '#FF6419', sealText: '#FFFFFF', whiteLogo: true },
  naranja: { label: 'Naranja', bg: '#F25A12', text: '#FFFFFF', accent: '#FFD98A', seal: '#003F7F', sealText: '#FFFFFF', whiteLogo: true },
  claro:   { label: 'Claro',   bg: '#FFF1DC', text: '#003F7F', accent: '#FF6419', seal: '#FF6419', sealText: '#FFFFFF', whiteLogo: false },
}

export const DEFAULT_CTA = 'Escríbenos y te ayudamos'

// Color inicial de cada idea: se reparten para que el perfil alterne colores
export const defaultStyle = (id) => {
  const keys = Object.keys(IMAGE_STYLES)
  return keys[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % keys.length]
}

export const TITLE_FONT = '"Bricolage Grotesque", Inter, system-ui, sans-serif'
export const BODY_FONT  = 'Inter, system-ui, sans-serif'
const PAD = 80

// Historias y reels van verticales; arriba y abajo Instagram tapa con botones
const isVertical = (format) => format === 'historia' || format === 'reel'
const sizeFor = (format) => isVertical(format)
  ? { w: 1080, h: 1920, top: 250, bottom: 330 }
  : { w: 1080, h: 1350, top: PAD, bottom: PAD }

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

const LINE = 1.02
// La letra más grande con la que el texto cabe en el espacio disponible
function fitText(ctx, text, { maxWidth, maxHeight, max, min }) {
  for (let size = max; ; size -= 4) {
    ctx.font = `800 ${size}px ${TITLE_FONT}`
    const lines = wrap(ctx, text, maxWidth)
    const fits  = lines.length * size * LINE <= maxHeight && lines.every((l) => ctx.measureText(l).width <= maxWidth)
    if (fits || size <= min) return { size, lines }
  }
}

const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0')

// Recorta la foto para llenar el espacio sin deformarla
function cover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height)
  const sw = w / scale, sh = h / scale
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

// Funde la foto con el color de la marca: `stops` = [[posición, opacidad], ...]
function fade(ctx, color, w, y0, y1, stops) {
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  stops.forEach(([at, a]) => g.addColorStop(at, alpha(color, a)))
  ctx.fillStyle = g
  ctx.fillRect(0, Math.min(y0, y1), w, Math.abs(y1 - y0))
}

// Hoja cuadriculada de cuaderno, para las imágenes sin foto
function gridPaper(ctx, w, h, color) {
  ctx.strokeStyle = alpha(color, 0.1)
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let x = 54; x < w; x += 54) { ctx.moveTo(x, 0); ctx.lineTo(x, h) }
  for (let y = 54; y < h; y += 54) { ctx.moveTo(0, y); ctx.lineTo(w, y) }
  ctx.stroke()
}

// La estrella de cuatro puntas del logo
function star(ctx, x, y, r, color) {
  ctx.fillStyle = color
  ctx.beginPath(); ctx.moveTo(x, y - r)
  for (const [px, py] of [[x + r, y], [x, y + r], [x - r, y], [x, y - r]]) ctx.quadraticCurveTo(x, y, px, py)
  ctx.fill()
}

// Trazo de plumón bajo la última línea del titular
function marker(ctx, x, y, width, size, color) {
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(10, size * 0.1)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x + 6, y + size * 0.05)
  ctx.quadraticCurveTo(x + width * 0.45, y - size * 0.09, x + width - 6, y)
  ctx.stroke()
}

function drawLogo(ctx, logo, x, y, w, white) {
  const h = w * logo.height / logo.width
  if (!white) { ctx.drawImage(logo, x, y, w, h); return h }
  const c = document.createElement('canvas')
  c.width = logo.width; c.height = logo.height
  const cx = c.getContext('2d')
  cx.drawImage(logo, 0, 0)
  cx.globalCompositeOperation = 'source-in'
  cx.fillStyle = '#FFFFFF'
  cx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(c, x, y, w, h)
  return h
}

// Sello redondo e inclinado con el precio más bajo de los productos
function priceSeal(ctx, x, y, r, products, colors) {
  const price = fmt(Math.min(...products.map((p) => p.price)))
  ctx.save()
  ctx.translate(x, y); ctx.rotate(-0.14)
  ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 12
  ctx.fillStyle = colors.seal
  ctx.beginPath()
  const points = 18
  for (let i = 0; i <= 360; i += 2) {
    const a = i * Math.PI / 180
    const rr = r * (1 + 0.035 * Math.cos(a * points))
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
  }
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = colors.sealText
  ctx.textAlign = 'center'
  let size = 76
  do { ctx.font = `800 ${size}px ${TITLE_FONT}`; size -= 2 } while (ctx.measureText(price).width > r * 1.6)
  const many = products.length > 1
  ctx.fillText(price, 0, many ? 18 : 4)
  if (many) { ctx.font = `600 32px ${BODY_FONT}`; ctx.fillText('desde', 0, -44) }
  ctx.restore()
}

export function drawPost(canvas, { text, cta, format, products, style, photo, logo }) {
  const { w, h, top, bottom } = sizeFor(format)
  const colors = IMAGE_STYLES[style] || IMAGE_STYLES.azul
  const inner  = w - PAD * 2
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.textBaseline = 'middle'

  ctx.fillStyle = colors.bg
  ctx.fillRect(0, 0, w, h)

  const logoH    = 340 * logo.height / logo.width
  const titleTop = top + logoH + 46
  // Con foto, el titular ocupa la mitad de arriba; sin foto, casi todo
  const titleEnd = photo ? h * 0.47 : h - bottom - (products.length ? 330 : 170)
  const { size, lines } = fitText(ctx, text, {
    maxWidth: inner, maxHeight: titleEnd - titleTop, max: photo ? 140 : 190, min: 52,
  })
  const titleBottom = titleTop + lines.length * size * LINE

  if (photo) {
    const from = titleTop * 0.6
    // En vertical la foto termina antes, para que la invitación no tape los objetos
    const vertical = isVertical(format)
    const photoEnd = vertical ? h - bottom + 40 : h
    cover(ctx, photo, 0, from, w, photoEnd - from)
    // Color pleno detrás del titular, que se abre hacia la foto
    fade(ctx, colors.bg, w, 0, titleBottom + 230, [[0, 1], [(titleBottom - 30) / (titleBottom + 230), 0.96], [1, 0]])
    fade(ctx, colors.bg, w, photoEnd - 190, photoEnd, [[0, 0], [1, vertical ? 1 : 0.85]])
  } else {
    gridPaper(ctx, w, h, colors.text)
    star(ctx, w - PAD - 50, top + 45, 58, colors.accent)
  }

  drawLogo(ctx, logo, PAD - 6, top, 340, colors.whiteLogo)

  ctx.font = `800 ${size}px ${TITLE_FONT}`
  ctx.fillStyle = colors.text
  let y = titleTop + size * LINE / 2
  lines.forEach((l) => { ctx.fillText(l, PAD, y); y += size * LINE })
  marker(ctx, PAD, titleBottom + size * 0.12, ctx.measureText(lines[lines.length - 1] || '').width, size, colors.accent)

  if (products.length) {
    const r = 128
    priceSeal(ctx, w - PAD - r + 40, h - bottom - r - (cta ? 96 : 0), r, products, colors)
  }

  if (cta) {
    let s = 42
    do { ctx.font = `700 ${s}px ${BODY_FONT}`; s -= 2 } while (ctx.measureText(cta).width > inner - 110)
    const width = ctx.measureText(cta).width + 80
    ctx.fillStyle = colors.accent
    ctx.beginPath(); ctx.roundRect(PAD, h - bottom - 86, width, 86, 43); ctx.fill()
    ctx.fillStyle = style === 'claro' ? '#FFFFFF' : '#002B57'
    ctx.fillText(cta, PAD + 40, h - bottom - 42)
  }
}
