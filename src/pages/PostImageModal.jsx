import { useState, useEffect, useRef } from 'react'
import { Modal, Button, Chips, Field, Notice, inputCls } from '../components/ui'
import { updatePost, generatePostPhoto } from '../firebase/marketing'
import {
  TEMPLATES, COLORS, SIZES, FONTS, DEFAULT_CTA, defaultTemplate, defaultColor, defaultSize, drawPost, drawSlide, loadImage,
} from '../lib/postImage'
import { imageSlides } from '../lib/marketing'
import { normalize } from '../lib/text'

const TEMPLATE_OPTIONS = Object.entries(TEMPLATES).map(([key, label]) => ({ key, label }))
const SIZE_OPTIONS     = Object.entries(SIZES).map(([key, z]) => ({ key, label: z.label }))
const COLOR_OPTIONS    = Object.entries(COLORS).map(([key, c]) => ({ key, label: c.label }))

// Fotos de la IA ya pagadas y el diseño para el que se hicieron:
// { img, template, color }. Se guardan aquí para no perderlas al cerrar la
// ventana. Duran hasta recargar la página.
const aiPhotos = new Map()

export default function PostImageModal({ post, products, business, onClose }) {
  const canvasRef = useRef(null)
  const aiPhoto = aiPhotos.get(post.id)
  const [text, setText]   = useState(post.imageText || post.title)
  const [sub, setSub]     = useState(post.imageSub || '')
  const [cta, setCta]     = useState(post.imageCta ?? DEFAULT_CTA)
  const [badge, setBadge] = useState(post.imageBadge || '')
  const [showPrice, setShowPrice] = useState(!post.imageNoPrice)
  const [template, setTemplate] = useState(aiPhoto?.template || post.imageTemplate || defaultTemplate(post))
  const [color, setColor] = useState(aiPhoto?.color || (COLORS[post.imageColor] ? post.imageColor : defaultColor(post.id)))
  const [size, setSize]   = useState(SIZES[post.imageSize] ? post.imageSize : defaultSize(post.format))
  const [slides, setSlides] = useState(() => imageSlides(post))
  const [page, setPage]   = useState(0) // 0: portada
  const [photo, setPhoto] = useState(aiPhoto?.img || null)
  const [madeFor, setMadeFor] = useState(aiPhoto || null) // null: foto propia
  const [description, setDescription] = useState(post.visual || '')
  const [working, setWorking] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [logo, setLogo]   = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    // Sin esperar la tipografía, la primera imagen saldría con otra letra
    Promise.all([loadImage('/logo.png'), ...FONTS.map((f) => document.fonts.load(f).catch(() => {}))])
      .then(([img]) => setLogo(img))
      .catch(() => setError('No se pudo cargar el logo. Revisa la conexión y vuelve a abrir esta ventana.'))
  }, [])

  useEffect(() => {
    if (logo) paint(canvasRef.current, page)
  }) // la vista previa depende de casi todo el estado: se redibuja siempre

  const paint = (canvas, n) => {
    const common = { template, color, size, photo, logo, cta: cta.trim(), handle: business.instagram, whatsapp: business.whatsapp }
    if (n > 0) drawSlide(canvas, { ...common, slide: slides[n - 1], index: n - 1, total: slides.length })
    else drawPost(canvas, { ...common, badge, products: showPrice ? products : [], text: text.trim(), sub: sub.trim() })
  }

  const setSlide = (key) => (e) =>
    setSlides((all) => all.map((s, i) => (i === page - 1 ? { ...s, [key]: e.target.value } : s)))

  const choosePhoto = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // permite volver a elegir la misma foto
    if (!file) return
    setError('')
    const url = URL.createObjectURL(file)
    try { setPhoto(await loadImage(url)); setMadeFor(null) }
    catch { setError('No se pudo abrir esa foto. Prueba con una en formato JPG o PNG.') }
    finally { URL.revokeObjectURL(url) }
  }

  const createPhoto = async () => {
    setWorking(true); setError('')
    try {
      const img = await loadImage(await generatePostPhoto({ description, template, color, aspect: size }))
      const made = { img, template, color }
      aiPhotos.set(post.id, made)
      setPhoto(img); setMadeFor(made)
    } catch (err) {
      console.error(err)
      setError(`No se pudo crear la foto: ${err.message}`)
    } finally { setWorking(false) }
  }

  const removePhoto = () => { aiPhotos.delete(post.id); setPhoto(null); setMadeFor(null) }

  // Portada y láminas, en orden
  const getFiles = async () => {
    const name = normalize(post.title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'publicacion'
    const files = []
    for (let n = 0; n <= slides.length; n++) {
      const canvas = document.createElement('canvas')
      paint(canvas, n)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('Imagen vacía')
      files.push(new File([blob], slides.length ? `${name}-${n + 1}.png` : `${name}.png`, { type: 'image/png' }))
    }
    return files
  }

  // Se recuerdan los textos y el diseño; si falla, la imagen igual se entrega
  const remember = () => {
    updatePost(post.id, {
      imageText: text.trim(), imageSub: sub.trim(), imageCta: cta.trim(), imageBadge: badge.trim(),
      imageTemplate: template, imageColor: color, imageNoPrice: !showPrice, imageSize: size,
      ...(slides.length ? { slides } : {}),
    }).catch(console.error)
  }

  const download = async () => {
    setError(''); setExporting(true)
    try {
      for (const file of await getFiles()) {
        const url = URL.createObjectURL(file)
        const a   = document.createElement('a')
        a.href = url; a.download = file.name; a.click()
        setTimeout(() => URL.revokeObjectURL(url), 10000)
        await new Promise((r) => setTimeout(r, 250)) // seguidas, el navegador se salta algunas
      }
      remember()
    } catch (err) { console.error(err); setError('No se pudo crear la imagen. Intenta de nuevo.') }
    finally { setExporting(false) }
  }

  const share = async () => {
    setError(''); setExporting(true)
    try {
      await navigator.share({ files: await getFiles() })
      remember()
    } catch (err) {
      if (err.name === 'AbortError') return // cerró el menú de compartir
      console.error(err); setError('No se pudo compartir. Descarga la imagen y súbela desde la galería.')
    } finally { setExporting(false) }
  }

  const canShare = Boolean(navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }))
  const ready    = logo && text.trim()

  return (
    <Modal title="Imagen de la publicación" onClose={onClose} locked size="max-w-3xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-3">
          <canvas ref={canvasRef} role="img" aria-label={`Vista previa: ${page ? slides[page - 1].title : text}`}
            className="max-h-[45vh] sm:max-h-[65vh] max-w-full mx-auto rounded-xl border border-black/[0.08] dark:border-white/[0.1]" />
          {slides.length > 0 && (
            <Chips value={page} onChange={setPage}
              options={[{ key: 0, label: 'Portada' }, ...slides.map((_, i) => ({ key: i + 1, label: String(i + 2) }))]} />
          )}
        </div>
        <div className="flex flex-col gap-3">
          {page > 0 ? <>
            <Field label={`Título de la lámina ${page + 1}`}>
              <input value={slides[page - 1].title} onChange={setSlide('title')} maxLength={60} className={inputCls} />
            </Field>
            <Field label="Texto de la lámina">
              <textarea value={slides[page - 1].text} onChange={setSlide('text')} maxLength={220} rows={4}
                className={inputCls.replace('h-9', 'py-2 resize-none')} />
            </Field>
          </> : <>
          <Field label="Titular">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={60} className={inputCls} />
          </Field>
          <Field label="Bajada">
            <input value={sub} onChange={(e) => setSub(e.target.value)} maxLength={45} className={inputCls} />
          </Field>
          <Field label="Botón">
            <input value={cta} onChange={(e) => setCta(e.target.value)} maxLength={28} className={inputCls} />
          </Field>
          <Field label="Etiqueta">
            <input value={badge} onChange={(e) => setBadge(e.target.value)} maxLength={24}
              placeholder={products.length ? 'Vacía: muestra el precio' : 'Ej: 10% dcto'} className={inputCls} />
          </Field>
          {products.length > 0 && !badge.trim() && (
            <label className="flex items-center gap-2 text-[12px] text-gray-600 dark:text-white/60">
              <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
              Mostrar el precio{products.length > 1 ? ' más bajo' : ''}
            </label>
          )}
          </>}
          <div className="flex flex-col gap-1">
            <span className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">Diseño</span>
            <Chips options={TEMPLATE_OPTIONS} value={template} onChange={setTemplate} disabled={working} />
            <Chips options={SIZE_OPTIONS} value={size} onChange={setSize} disabled={working} />
            <Chips options={COLOR_OPTIONS} value={color} onChange={setColor} disabled={working} />
            {madeFor && (madeFor.template !== template || madeFor.color !== color) && (
              <Notice className="mt-1">
                Esta foto se creó para {TEMPLATES[madeFor.template]} {COLORS[madeFor.color].label}. Vuelve a ese diseño o crea otra foto.
              </Notice>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center rounded-xl px-4 py-2 text-[12px] font-medium cursor-pointer
              bg-black/5 dark:bg-white/[0.06] text-gray-700 dark:text-white/70 border border-black/[0.08] dark:border-white/[0.1]
              focus-within:ring-2 focus-within:ring-indigo-500/30">
              {photo ? 'Usar otra foto mía' : 'Agregar foto mía'}
              <input type="file" accept="image/*" onChange={choosePhoto} className="sr-only" />
            </label>
            {photo && <Button variant="secondary" onClick={removePhoto}>Quitar foto</Button>}
          </div>
          <Field label="Qué debe mostrar la foto">
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={600} rows={3} disabled={working}
              className={inputCls.replace('h-9', 'py-2 resize-none')} />
          </Field>
          <div>
            <Button variant="secondary" onClick={createPhoto} disabled={working || !description.trim()}>
              {working ? 'Creando foto...' : 'Crear foto con IA'}
            </Button>
            <p className="text-[11px] text-gray-500 dark:text-white/40 mt-1.5">
              La foto se crea para el diseño y color elegidos, así que elígelos antes. Cada una cuesta cerca de US$0,07. Revisa que no muestre algo que no vendes.
            </p>
          </div>
          {error && <Notice variant="error">{error}</Notice>}
          <div className="flex flex-wrap gap-2 mt-auto">
            <Button onClick={download} disabled={!ready || exporting}>{exporting ? 'Preparando...' : slides.length ? `Descargar ${slides.length + 1} láminas` : 'Descargar imagen'}</Button>
            {canShare && <Button variant="secondary" onClick={share} disabled={!ready || exporting}>Compartir</Button>}
          </div>
        </div>
      </div>
    </Modal>
  )
}
