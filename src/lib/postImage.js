import { fmt } from './format'

// Dibuja la imagen de una publicación con una de las plantillas. En todas el
// producto es el protagonista y ocupa la franja del medio: arriba va el titular
// y abajo la invitación. La foto con IA se pide con esa misma composición
// (functions/marketing.js). Se arma en el navegador.

export const TEMPLATES = { impacto: 'Impacto', oferta: 'Oferta', vitrina: 'Vitrina', tono: 'Tono' }

// `ink`: color del texto sobre el color pleno. Los mismos nombres de color
// están en functions/marketing.js, para pedir la foto a juego.
export const COLORS = {
  azul:     { label: 'Azul',     deep: '#00112A', mid: '#00458C', glow: '#2B8BF2', accent: '#FF6419', hi: '#FFB020', ink: '#FFFFFF' },
  naranja:  { label: 'Naranja',  deep: '#2E0D00', mid: '#EE5510', glow: '#FF9A4D', accent: '#003F7F', hi: '#FFD27A', ink: '#FFFFFF' },
  turquesa: { label: 'Turquesa', deep: '#002827', mid: '#0F7F84', glow: '#4CC7C2', accent: '#FF6419', hi: '#FFE08A', ink: '#FFFFFF' },
  amarillo: { label: 'Amarillo', deep: '#241700', mid: '#FFC21A', glow: '#FFE07A', accent: '#D9480F', hi: '#FFC21A', ink: '#00264D' },
  rosado:   { label: 'Rosado',   deep: '#2B0016', mid: '#D92B74', glow: '#FF85B5', accent: '#00458C', hi: '#FFD27A', ink: '#FFFFFF' },
  morado:   { label: 'Morado',   deep: '#14002E', mid: '#5B2BB5', glow: '#9A6BFF', accent: '#E8461E', hi: '#FFC94D', ink: '#FFFFFF' },
  verde:    { label: 'Verde',    deep: '#00200F', mid: '#137A43', glow: '#4CC97F', accent: '#E8461E', hi: '#FFE08A', ink: '#FFFFFF' },
  rojo:     { label: 'Rojo',     deep: '#26000A', mid: '#C4152F', glow: '#FF5A6E', accent: '#00458C', hi: '#FFC94D', ink: '#FFFFFF' },
}

export const DEFAULT_CTA = 'Escríbenos'

const pick = (options, id) => {
  const keys = Object.keys(options)
  return keys[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % keys.length]
}
// Punto de partida de cada idea, para que el perfil alterne sin dejar la marca
export const defaultColor    = (id) => pick(COLORS, id)
export const defaultTemplate = (post) => (post.imageBadge ? 'oferta' : pick(TEMPLATES, `${post.id}·`))

const HEAVY  = 'Montserrat, Inter, sans-serif'
const NARROW = 'Anton, Impact, sans-serif'
export const FONTS = [
  `italic 900 40px ${HEAVY}`, `italic 800 40px ${HEAVY}`, `italic 600 40px ${HEAVY}`,
  `800 40px ${HEAVY}`, `600 40px ${HEAVY}`, `400 40px ${NARROW}`,
]

const PAD = 72
// En vertical, Instagram y WhatsApp tapan arriba y abajo con sus botones
export const SIZES = {
  '4:5':  { label: 'Publicación', w: 1080, h: 1350, top: 64, bottom: 56 },
  '1:1':  { label: 'Cuadrada',    w: 1080, h: 1080, top: 52, bottom: 44 },
  '9:16': { label: 'Historia',    w: 1080, h: 1920, top: 200, bottom: 270 },
}
export const defaultSize = (format) => (['historia', 'reel', 'whatsapp'].includes(format) ? '9:16' : '4:5')

export const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error('No se pudo abrir la imagen'))
  img.src = src
})

// ─── Herramientas ────────────────────────────────────────────────────────────
const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0')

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
function fitText(ctx, text, { font, line, maxWidth, maxHeight, max, min = 48 }) {
  for (let size = max; ; size -= 4) {
    ctx.font = font(size)
    const lines = wrap(ctx, text, maxWidth)
    const fits  = lines.length * size * line <= maxHeight && lines.every((l) => ctx.measureText(l).width <= maxWidth)
    if (fits || size <= min) return { size, lines, height: lines.length * size * line }
  }
}

// Achica una línea hasta que quepa y deja puesta la letra
function fitLine(ctx, text, font, size, maxWidth) {
  let s = size
  do { ctx.font = font(s); s -= 2 } while (s > 16 && ctx.measureText(text).width > maxWidth)
  return ctx.measureText(text).width
}

function cover(ctx, img, w, h) {
  const scale = Math.max(w / img.width, h / img.height)
  const sw = w / scale, sh = h / scale
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, w, h)
}

function fade(ctx, color, w, y0, y1, a0, a1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(0, alpha(color, a0)); g.addColorStop(1, alpha(color, a1))
  ctx.fillStyle = g
  ctx.fillRect(0, y0, w, y1 - y0)
}

function glow(ctx, x, y, r, color, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, alpha(color, a)); g.addColorStop(1, alpha(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

const polygon = (ctx, points, fill) => {
  ctx.fillStyle = fill
  ctx.beginPath(); points.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.closePath(); ctx.fill()
}

const shadow = (ctx, a, blur, y) => { ctx.shadowColor = `rgba(0,0,0,${a})`; ctx.shadowBlur = blur; ctx.shadowOffsetY = y }
const noShadow = (ctx) => { ctx.shadowColor = 'transparent' }

// Dibuja inclinado, como si el texto avanzara
const tilted = (ctx, x, y, draw, { rotate = -0.07, skew = -0.1 } = {}) => {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rotate); ctx.transform(1, 0, skew, 1, 0, 0); draw(); ctx.restore()
}

// Logo de un solo color, para que se lea sobre cualquier fondo
function drawLogo(ctx, logo, x, y, w, color = '#FFFFFF') {
  const c = document.createElement('canvas')
  c.width = logo.width; c.height = logo.height
  const cx = c.getContext('2d')
  cx.drawImage(logo, 0, 0)
  cx.globalCompositeOperation = 'source-in'
  cx.fillStyle = color
  cx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(c, x, y, w, w * logo.height / logo.width)
}

// Botón con flecha
function button(ctx, cx, cy, text, { fill, color, circle, arrow, stroke }) {
  const h = 84
  const tw = fitLine(ctx, text, (s) => `800 ${s}px ${HEAVY}`, 36, 640)
  const w = tw + 146, x = cx - w / 2, y = cy - h / 2
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2)
  if (fill) { shadow(ctx, 0.3, 26, 10); ctx.fillStyle = fill; ctx.fill(); noShadow(ctx) }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 4; ctx.stroke() }
  ctx.fillStyle = color
  ctx.textAlign = 'left'
  ctx.fillText(text, x + 42, cy + 2)
  const ax = x + w - h / 2
  ctx.fillStyle = circle
  ctx.beginPath(); ctx.arc(ax, cy, h / 2 - 10, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = arrow; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  ctx.beginPath(); ctx.moveTo(ax - 14, cy); ctx.lineTo(ax + 13, cy); ctx.moveTo(ax + 3, cy - 11); ctx.lineTo(ax + 14, cy); ctx.lineTo(ax + 3, cy + 11); ctx.stroke()
}

// Lo que dice el sello: el texto elegido ("10% dcto") o el precio más bajo.
// La parte con el número va grande y el resto, chica.
export function badgeText(badge, products) {
  const clean = String(badge || '').trim()
  if (clean) {
    const words = clean.split(/\s+/)
    const i = Math.max(words.findIndex((w) => /\d/.test(w)), 0)
    return { above: words.slice(0, i).join(' '), big: words[i], below: words.slice(i + 1).join(' ') }
  }
  if (!products.length) return null
  return { above: products.length > 1 ? 'desde' : '', big: fmt(Math.min(...products.map((p) => p.price))), below: '' }
}

// Textos del sello, centrados en el origen
function badgeLines(ctx, b, { width, big, small, bigFont, smallFont, bigColor, smallColor }) {
  ctx.textAlign = 'center'
  const shift = (b.above ? small * 0.55 : 0) - (b.below ? small * 0.55 : 0)
  fitLine(ctx, b.big, bigFont, big, width)
  ctx.fillStyle = bigColor
  ctx.fillText(b.big, 0, shift)
  ctx.fillStyle = smallColor
  const gap = big * 0.5 + small * 0.55
  if (b.above) { fitLine(ctx, b.above, smallFont, small, width); ctx.fillText(b.above, 0, shift - gap) }
  if (b.below) { fitLine(ctx, b.below, smallFont, small, width); ctx.fillText(b.below, 0, shift + gap) }
}

// ─── Plantillas ──────────────────────────────────────────────────────────────

// Oscura y dramática: titular inclinado, cinta y etiqueta de precio
function impacto(ctx, d) {
  const { w, h, top, bottom, c, photo } = d
  if (photo) {
    cover(ctx, photo, w, h)
    fade(ctx, c.deep, w, 0, h * 0.5, 0.7, 0)
  } else {
    ctx.fillStyle = c.deep; ctx.fillRect(0, 0, w, h)
    glow(ctx, w * 0.62, h * 0.4, w * 0.85, c.mid, 1)
    glow(ctx, w * 0.7, h * 0.36, w * 0.45, c.glow, 0.55)
  }

  // Cintas del pie: tapan el borde de la foto y sostienen la invitación
  const foot = h - bottom - 210
  shadow(ctx, 0.45, 40, -8)
  polygon(ctx, [[0, foot - 70], [w * 0.62, foot + 40], [w, foot - 40], [w, h], [0, h]], c.mid)
  noShadow(ctx)
  polygon(ctx, [[0, foot + 20], [w * 0.62, foot + 95], [w, foot + 40], [w, h], [0, h]], c.deep)
  ctx.strokeStyle = alpha(c.glow, 0.6); ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(0, foot - 100); ctx.lineTo(w * 0.62, foot + 10); ctx.lineTo(w, foot - 70); ctx.stroke()
  // Esquina superior, en espejo
  polygon(ctx, [[0, 0], [w * 0.4, 0], [w * 0.16, top * 0.5], [0, top * 0.28]], c.mid)

  drawLogo(ctx, d.logo, PAD, top, 290)
  if (d.handle) {
    ctx.textAlign = 'right'; ctx.fillStyle = '#FFFFFF'
    fitLine(ctx, d.handle, (s) => `800 ${s}px ${HEAVY}`, 30, 440)
    ctx.fillText(d.handle, w - PAD, top + 44)
  }

  const font  = (s) => `italic 900 ${s}px ${HEAVY}`
  const start = top + (photo ? 150 : 230)
  const end   = photo ? h * 0.43 : foot - 200
  const { size, lines, height } = fitText(ctx, d.text, {
    font, line: 0.92, maxWidth: w - PAD * 2 - 40, maxHeight: end - start - (d.sub ? 70 : 0), max: photo ? 190 : 230,
  })
  tilted(ctx, PAD + 10, start + 40, () => {
    ctx.textAlign = 'left'; ctx.font = font(size)
    shadow(ctx, 0.45, 30, 12)
    lines.forEach((l, i) => {
      ctx.fillStyle = lines.length > 1 && i === lines.length - 1 ? c.hi : '#FFFFFF'
      ctx.fillText(l, 0, size * 0.46 + i * size * 0.92)
    })
    noShadow(ctx)
    if (d.sub) {
      const tw = fitLine(ctx, d.sub, (s) => `italic 800 ${s}px ${HEAVY}`, 42, w - PAD * 2 - 120)
      ctx.fillStyle = c.accent
      ctx.fillRect(8, height + 14, tw + 56, 72)
      ctx.fillStyle = '#FFFFFF'
      ctx.fillText(d.sub, 36, height + 51)
    }
  })

  if (d.badge) {
    const bw = 300, bh = 190
    tilted(ctx, w - PAD - bw / 2 + 14, photo ? h * 0.49 : foot - 130, () => {
      shadow(ctx, 0.4, 34, 14)
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(-bw / 2, -bh / 2, bw, bh)
      noShadow(ctx)
      ctx.fillStyle = c.accent; ctx.beginPath(); ctx.arc(bw / 2 - 24, -bh / 2 + 24, 9, 0, Math.PI * 2); ctx.fill()
      badgeLines(ctx, d.badge, {
        width: bw - 44, big: 82, small: 36, bigColor: c.accent, smallColor: c.deep,
        bigFont: (s) => `italic 900 ${s}px ${HEAVY}`, smallFont: (s) => `italic 800 ${s}px ${HEAVY}`,
      })
    })
  }
  if (d.cta) button(ctx, w / 2, h - bottom - 84, d.cta, { fill: '#FFFFFF', color: c.deep, circle: c.accent, arrow: '#FFFFFF' })
  footer(ctx, d)
}

// Color pleno y producto sobre podio: titular angosto y centrado
function vitrina(ctx, d) {
  const { w, h, top, bottom, c, photo } = d
  if (photo) {
    cover(ctx, photo, w, h)
    fade(ctx, c.mid, w, 0, h * 0.46, 0.75, 0)
    fade(ctx, c.mid, w, h * 0.76, h, 0, 0.9)
  } else {
    ctx.fillStyle = c.mid; ctx.fillRect(0, 0, w, h)
    glow(ctx, w / 2, h * 0.5, w * 0.9, c.glow, 0.75)
    ctx.strokeStyle = alpha(c.ink, 0.55); ctx.lineWidth = 3
    ctx.beginPath(); ctx.roundRect(PAD, top + 140, w - PAD * 2, h - top - bottom - 340, 44); ctx.stroke()
  }
  drawLogo(ctx, d.logo, w / 2 - 145, top, 290, c.ink)

  const start = top + (photo ? 112 : 165)
  const end   = photo ? h * 0.42 : h - bottom - (d.badge ? 450 : 260)
  const { size, lines, height } = fitText(ctx, d.text.toLocaleUpperCase('es'), {
    font: (s) => `400 ${s}px ${NARROW}`, line: 1.12, maxWidth: w - PAD * 2 - (photo ? 0 : 90),
    maxHeight: end - start - (d.sub ? 70 : 0), max: photo ? 220 : 250,
  })
  ctx.font = `400 ${size}px ${NARROW}`
  ctx.textAlign = 'center'; ctx.fillStyle = c.ink
  shadow(ctx, 0.22, 24, 8)
  const y0 = photo ? start : start + (end - start - height) / 2
  lines.forEach((l, i) => ctx.fillText(l, w / 2, y0 + size * 0.58 + i * size * 1.12))
  noShadow(ctx)
  if (d.sub) {
    fitLine(ctx, d.sub, (s) => `italic 600 ${s}px ${HEAVY}`, 46, w - PAD * 2 - (photo ? 0 : 90))
    ctx.fillText(d.sub, w / 2, y0 + height + 38)
  }

  if (d.badge) {
    const r = 122
    ctx.save()
    ctx.translate(photo ? w - PAD - r + 24 : w / 2, photo ? h * 0.52 : h - bottom - 300)
    ctx.fillStyle = c.deep; ctx.globalAlpha = photo ? 0.72 : 1
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill()
    ctx.globalAlpha = 1; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 5; ctx.stroke()
    badgeLines(ctx, d.badge, {
      width: r * 1.66, big: 76, small: 36, bigColor: '#FFFFFF', smallColor: '#FFFFFF',
      bigFont: (s) => `400 ${s}px ${NARROW}`, smallFont: (s) => `400 ${s}px ${NARROW}`,
    })
    ctx.restore()
  }
  if (d.cta) button(ctx, w / 2, h - bottom - 84, d.cta, { stroke: c.ink, color: c.ink, circle: c.ink, arrow: c.mid })
  footer(ctx, d)
}

// Todo en un mismo color: producto flotando, líneas finas y mucho aire
function tono(ctx, d) {
  const { w, h, top, bottom, c, photo } = d
  if (photo) {
    cover(ctx, photo, w, h)
    fade(ctx, c.mid, w, 0, h * 0.45, 0.6, 0)
    fade(ctx, c.mid, w, h * 0.66, h * 0.86, 0, 0.8)
    ctx.fillStyle = alpha(c.mid, 0.8); ctx.fillRect(0, h * 0.86, w, h * 0.14)
  } else {
    ctx.fillStyle = c.mid; ctx.fillRect(0, 0, w, h)
    glow(ctx, w * 0.85, h * 0.25, w * 0.8, c.glow, 0.8)
    if (c.ink === '#FFFFFF') glow(ctx, w * 0.1, h * 0.8, w * 0.7, c.deep, 0.35)
  }
  ctx.fillStyle = 'rgba(255,255,255,0.13)'
  ctx.fillRect(0, h * 0.5, w * 0.34, 130)
  ctx.fillRect(w * 0.62, h * 0.66, w * 0.38, 150)
  ctx.strokeStyle = alpha(c.ink, 0.85); ctx.lineWidth = 4
  // Con foto encierra el producto; sin foto, la etiqueta. Sin nada, sobra.
  const ring = { x: w * 0.68, y: h * 0.59, r: w * (photo ? 0.25 : 0.22) }
  if (photo || d.badge) { ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2); ctx.stroke() }

  drawLogo(ctx, d.logo, w / 2 - 145, top, 290, c.ink)
  const start = top + 122
  const end   = photo ? h * 0.42 : d.badge ? ring.y - ring.r - 20 : h * 0.72
  const font  = (s) => `italic 800 ${s}px ${HEAVY}`
  const { size, lines, height } = fitText(ctx, d.text.toLocaleUpperCase('es'), {
    font, line: 1, maxWidth: w - PAD * 2 - 60, maxHeight: end - start, max: photo ? 150 : 190,
  })
  ctx.font = font(size); ctx.textAlign = 'left'; ctx.fillStyle = c.ink
  shadow(ctx, 0.2, 26, 8)
  lines.forEach((l, i) => ctx.fillText(l, PAD + 30, start + size * 0.5 + i * size))
  noShadow(ctx)

  const low = h - bottom - 178
  if (d.sub) {
    if ('letterSpacing' in ctx) ctx.letterSpacing = '5px'
    ctx.textAlign = 'center'
    fitLine(ctx, d.sub.toLocaleUpperCase('es'), (s) => `800 ${s}px ${HEAVY}`, 36, w - PAD * 2)
    ctx.fillText(d.sub.toLocaleUpperCase('es'), w / 2, low)
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
  }
  if (d.badge && !photo) {
    ctx.save(); ctx.translate(ring.x, ring.y)
    badgeLines(ctx, d.badge, {
      width: ring.r * 1.6, big: 124, small: 48, bigColor: c.ink, smallColor: c.ink,
      bigFont: font, smallFont: (s) => `italic 600 ${s}px ${HEAVY}`,
    })
    ctx.restore()
  } else if (d.badge) {
    ctx.save(); ctx.translate(PAD + 145, Math.min(start + height + 105, h * 0.5))
    ctx.fillStyle = c.ink; shadow(ctx, 0.18, 26, 10)
    ctx.fillRect(-115, -75, 230, 150); noShadow(ctx)
    badgeLines(ctx, d.badge, {
      width: 200, big: 62, small: 30, bigColor: c.mid, smallColor: c.mid,
      bigFont: font, smallFont: (s) => `italic 600 ${s}px ${HEAVY}`,
    })
    ctx.restore()
  }
  if (d.cta) button(ctx, w / 2, h - bottom - 84, d.cta, { fill: c.ink, color: c.mid, circle: c.mid, arrow: c.ink })
  footer(ctx, d)
}

// La oferta es la protagonista: el número va gigante y el producto, debajo
function oferta(ctx, d) {
  const { w, h, top, bottom, c, photo } = d
  if (photo) {
    cover(ctx, photo, w, h)
    fade(ctx, c.mid, w, 0, h * 0.62, 0.95, 0)
    fade(ctx, c.mid, w, h * 0.76, h, 0, 0.92)
  } else {
    ctx.fillStyle = c.mid; ctx.fillRect(0, 0, w, h)
    // Rayos que salen desde el número
    const cy = h * 0.46
    for (let i = 0; i < 24; i += 2) {
      const a = (i * Math.PI) / 12, b = ((i + 1) * Math.PI) / 12
      polygon(ctx, [[w / 2, cy], [w / 2 + Math.cos(a) * h, cy + Math.sin(a) * h], [w / 2 + Math.cos(b) * h, cy + Math.sin(b) * h]], alpha(c.glow, 0.3))
    }
    glow(ctx, w / 2, cy, w * 0.7, c.glow, 0.7)
  }
  drawLogo(ctx, d.logo, w / 2 - 145, top, 290, c.ink)

  const start = top + 118
  const low   = h - bottom - 150
  const title = fitText(ctx, d.text.toLocaleUpperCase('es'), {
    font: (s) => `400 ${s}px ${NARROW}`, line: 1.14, maxWidth: w - PAD * 2,
    maxHeight: d.badge ? h * 0.13 : h * 0.3, max: d.badge ? 104 : 230, min: 40,
  })
  ctx.font = `400 ${title.size}px ${NARROW}`
  ctx.textAlign = 'center'; ctx.fillStyle = c.ink
  title.lines.forEach((l, i) => ctx.fillText(l, w / 2, start + title.size * 0.58 + i * title.size * 1.14))

  if (d.badge) {
    const from  = start + title.height + 14
    const room  = (photo ? h * 0.52 : low - 90) - from
    const { above, below } = d.badge
    const tags = Boolean(above) + Boolean(below)
    let big = Math.min(room / (1.05 + tags * 0.3), 460)
    do { ctx.font = `400 ${big}px ${NARROW}`; big -= 4 } while (ctx.measureText(d.badge.big).width > w - PAD * 2 && big > 60)
    // Lo que acompaña al número ("hasta", "dcto") va en cintas, en su orden
    const y = from + room / 2 + (above ? big * 0.14 : 0) - (below ? big * 0.14 : 0)
    tilted(ctx, w / 2, y, () => {
      const ribbon = (text, cy) => {
        const size = Math.max(big * 0.18, 38)
        const tw = fitLine(ctx, text.toLocaleUpperCase('es'), (s) => `italic 900 ${s}px ${HEAVY}`, size, w * 0.6)
        ctx.fillStyle = c.accent; ctx.fillRect(-tw / 2 - 30, cy - size * 0.72, tw + 60, size * 1.44)
        ctx.fillStyle = '#FFFFFF'; ctx.fillText(text.toLocaleUpperCase('es'), 0, cy + 2)
      }
      ctx.textAlign = 'center'; ctx.fillStyle = c.ink
      shadow(ctx, 0.28, 36, 14); ctx.fillText(d.badge.big, 0, big * 0.04); noShadow(ctx)
      if (above) ribbon(above, -big * 0.64)
      if (below) ribbon(below, big * 0.66)
    }, { rotate: -0.05, skew: 0 })
  }
  if (d.sub) {
    ctx.textAlign = 'center'; ctx.fillStyle = c.ink
    fitLine(ctx, d.sub, (s) => `800 ${s}px ${HEAVY}`, 44, w - PAD * 2)
    ctx.fillText(d.sub, w / 2, low - 24)
  }
  if (d.cta) button(ctx, w / 2, h - bottom - 84, d.cta, { fill: c.ink, color: c.mid, circle: c.accent, arrow: '#FFFFFF' })
  footer(ctx, d)
}

function footer(ctx, d) {
  // En Impacto la cuenta ya va arriba y el pie es oscuro
  const dark = d.template === 'impacto'
  const text = [(!dark && d.handle) || 'Punto & Papel', d.whatsapp, 'San Fernando'].filter(Boolean).join('  ·  ')
  ctx.textAlign = 'center'; ctx.fillStyle = dark ? '#FFFFFF' : d.c.ink
  fitLine(ctx, text, (s) => `600 ${s}px ${HEAVY}`, 28, d.w - PAD * 2)
  ctx.fillText(text, d.w / 2, d.h - d.bottom - 10)
}

const DRAW = { impacto, oferta, vitrina, tono }

function prepare(canvas, { template, color, size, ...rest }) {
  const dims = SIZES[size] || SIZES['4:5']
  canvas.width = dims.w; canvas.height = dims.h
  const ctx = canvas.getContext('2d')
  ctx.textBaseline = 'middle'
  return [ctx, { ...rest, ...dims, template: DRAW[template] ? template : 'impacto', c: COLORS[color] || COLORS.azul }]
}

export function drawPost(canvas, { products, badge, ...rest }) {
  const [ctx, d] = prepare(canvas, rest)
  DRAW[d.template](ctx, { ...d, badge: badgeText(badge, products) })
}

// Una lámina interior de carrusel o historia, con la misma letra y color de la
// portada. `index` parte en 0 y no cuenta la portada.
export function drawSlide(canvas, { slide, index, total, ...rest }) {
  const [ctx, d] = prepare(canvas, rest)
  const { w, h, top, bottom, photo } = d
  const dark = d.template === 'impacto'
  const c    = d.c
  const bg   = dark ? c.deep : c.mid
  const ink  = dark ? '#FFFFFF' : c.ink
  const last = index === total - 1

  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
  if (photo) { ctx.globalAlpha = 0.16; cover(ctx, photo, w, h); ctx.globalAlpha = 1 }
  glow(ctx, w * 0.9, h * 0.15, w * 0.8, dark ? c.mid : c.glow, 0.7)

  drawLogo(ctx, d.logo, PAD, top, 260, ink)
  ctx.textAlign = 'right'; ctx.fillStyle = ink
  ctx.font = `800 32px ${HEAVY}`
  ctx.fillText(`${index + 2}/${total + 1}`, w - PAD, top + 40)

  const narrow = d.template === 'vitrina' || d.template === 'oferta'
  const title  = narrow || d.template === 'tono' ? slide.title.toLocaleUpperCase('es') : slide.title
  const font   = narrow ? (s) => `400 ${s}px ${NARROW}` : (s) => `italic 900 ${s}px ${HEAVY}`
  const line   = narrow ? 1.14 : 0.98
  const maxWidth = w - PAD * 2
  const from = top + 130, to = h - bottom - 170
  const head = fitText(ctx, title, { font, line, maxWidth, maxHeight: (to - from) * (slide.text ? 0.52 : 0.9), max: 170 })
  const body = slide.text
    ? fitText(ctx, slide.text, { font: (s) => `600 ${s}px ${HEAVY}`, line: 1.36, maxWidth, maxHeight: (to - from) * 0.42, max: 54, min: 30 })
    : { height: 0, lines: [] }
  const gap = body.height ? 76 : 0
  let y = from + (to - from - head.height - gap - body.height) / 2

  ctx.textAlign = 'left'
  ctx.font = font(head.size); ctx.fillStyle = dark ? c.hi : ink
  head.lines.forEach((l, i) => ctx.fillText(l, PAD, y + head.size * line * (i + 0.5)))
  y += head.height
  if (body.height) {
    ctx.fillStyle = c.accent; ctx.fillRect(PAD, y + 30, 130, 12)
    y += gap
    ctx.font = `600 ${body.size}px ${HEAVY}`; ctx.fillStyle = ink
    body.lines.forEach((l, i) => ctx.fillText(l, PAD, y + body.size * 1.36 * (i + 0.5)))
  }

  if (last && d.cta) button(ctx, w / 2, h - bottom - 84, d.cta, { fill: ink, color: bg, circle: c.accent, arrow: '#FFFFFF' })
  else {
    // Avance y flecha para seguir
    const step = 34, x0 = w / 2 - (total * step) / 2
    for (let i = 0; i <= total; i++) {
      ctx.fillStyle = i === index + 1 ? ink : alpha(ink, 0.35)
      ctx.beginPath(); ctx.arc(x0 + i * step, h - bottom - 84, 9, 0, Math.PI * 2); ctx.fill()
    }
    ctx.strokeStyle = ink; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    const ax = w - PAD, ay = h - bottom - 84
    ctx.beginPath(); ctx.moveTo(ax - 70, ay); ctx.lineTo(ax, ay); ctx.moveTo(ax - 24, ay - 22); ctx.lineTo(ax, ay); ctx.lineTo(ax - 24, ay + 22); ctx.stroke()
  }
  footer(ctx, d)
}
