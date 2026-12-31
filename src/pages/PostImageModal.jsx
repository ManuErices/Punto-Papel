import { useState, useEffect, useRef } from 'react'
import { Modal, Button, Chips, Field, Notice, inputCls } from '../components/ui'
import { updatePost, generatePostPhoto } from '../firebase/marketing'
import {
  TEMPLATES, COLORS, FONTS, DEFAULT_CTA, defaultTemplate, defaultColor, isVertical, drawPost, loadImage,
} from '../lib/postImage'
import { normalize } from '../lib/text'

const TEMPLATE_OPTIONS = Object.entries(TEMPLATES).map(([key, label]) => ({ key, label }))
const COLOR_OPTIONS    = Object.entries(COLORS).map(([key, c]) => ({ key, label: c.label }))

// Fotos de la IA ya pagadas y el diseño para el que se hicieron:
// { img, template, color }. Se guardan aquí para no perderlas al cerrar la
// ventana. Duran hasta recargar la página.
const aiPhotos = new Map()

// La cuenta es la misma en todas las imágenes: se recuerda en este equipo
const HANDLE_KEY = 'pp_instagram'
const savedHandle = () => { try { return localStorage.getItem(HANDLE_KEY) || '' } catch { return '' } }
const saveHandle  = (v) => { try { localStorage.setItem(HANDLE_KEY, v) } catch { /* sin almacenamiento */ } }

export default function PostImageModal({ post, products, onClose }) {
  const canvasRef = useRef(null)
  const aiPhoto = aiPhotos.get(post.id)
  const [text, setText]   = useState(post.imageText || post.title)
  const [sub, setSub]     = useState(post.imageSub || '')
  const [cta, setCta]     = useState(post.imageCta ?? DEFAULT_CTA)
  const [badge, setBadge] = useState(post.imageBadge || '')
  const [handle, setHandle] = useState(savedHandle)
  const [showPrice, setShowPrice] = useState(!post.imageNoPrice)
  const [template, setTemplate] = useState(aiPhoto?.template || post.imageTemplate || defaultTemplate(post.id))
  const [color, setColor] = useState(aiPhoto?.color || (COLORS[post.imageColor] ? post.imageColor : defaultColor(post.id)))
  const [photo, setPhoto] = useState(aiPhoto?.img || null)
  const [madeFor, setMadeFor] = useState(aiPhoto || null) // null: foto propia
  const [description, setDescription] = useState(post.visual || '')
  const [working, setWorking] = useState(false)
  const [logo, setLogo]   = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    // Sin esperar la tipografía, la primera imagen saldría con otra letra
    Promise.all([loadImage('/logo.png'), ...FONTS.map((f) => document.fonts.load(f).catch(() => {}))])
      .then(([img]) => setLogo(img))
      .catch(() => setError('No se pudo cargar el logo. Revisa la conexión y vuelve a abrir esta ventana.'))
  }, [])

  useEffect(() => {
    if (logo) drawPost(canvasRef.current, {
      template, color, format: post.format, photo, logo, badge, products: showPrice ? products : [],
      text: text.trim(), sub: sub.trim(), cta: cta.trim(), handle: handle.trim(),
    })
  }, [logo, template, color, post.format, photo, badge, showPrice, products, text, sub, cta, handle])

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
      const img = await loadImage(await generatePostPhoto({ description, template, color, vertical: isVertical(post.format) }))
      const made = { img, template, color }
      aiPhotos.set(post.id, made)
      setPhoto(img); setMadeFor(made)
    } catch (err) {
      console.error(err)
      setError(`No se pudo crear la foto: ${err.message}`)
    } finally { setWorking(false) }
  }

  const removePhoto = () => { aiPhotos.delete(post.id); setPhoto(null); setMadeFor(null) }

  const getFile = () => new Promise((resolve, reject) => {
    const name = `${normalize(post.title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'publicacion'}.png`
    canvasRef.current.toBlob((b) => (b ? resolve(new File([b], name, { type: 'image/png' })) : reject(new Error('Imagen vacía'))), 'image/png')
  })

  // Se recuerdan los textos y el diseño; si falla, la imagen igual se entrega
  const remember = () => {
    updatePost(post.id, {
      imageText: text.trim(), imageSub: sub.trim(), imageCta: cta.trim(), imageBadge: badge.trim(),
      imageTemplate: template, imageColor: color, imageNoPrice: !showPrice,
    }).catch(console.error)
  }

  const download = async () => {
    setError('')
    try {
      const file = await getFile()
      const url  = URL.createObjectURL(file)
      const a    = document.createElement('a')
      a.href = url; a.download = file.name; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      remember()
    } catch (err) { console.error(err); setError('No se pudo crear la imagen. Intenta de nuevo.') }
  }

  const share = async () => {
    setError('')
    try {
      await navigator.share({ files: [await getFile()] })
      remember()
    } catch (err) {
      if (err.name === 'AbortError') return // cerró el menú de compartir
      console.error(err); setError('No se pudo compartir. Descarga la imagen y súbela desde la galería.')
    }
  }

  const canShare = Boolean(navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }))
  const ready    = logo && text.trim()

  return (
    <Modal title="Imagen de la publicación" onClose={onClose} locked size="max-w-3xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <canvas ref={canvasRef} role="img" aria-label={`Vista previa: ${text}`}
          className="max-h-[45vh] sm:max-h-[65vh] max-w-full mx-auto rounded-xl border border-black/[0.08] dark:border-white/[0.1]" />
        <div className="flex flex-col gap-3">
          <Field label="Titular">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={60} className={inputCls} />
          </Field>
          <Field label="Bajada">
            <input value={sub} onChange={(e) => setSub(e.target.value)} maxLength={45} className={inputCls} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Botón">
              <input value={cta} onChange={(e) => setCta(e.target.value)} maxLength={28} className={inputCls} />
            </Field>
            <Field label="Tu Instagram">
              <input value={handle} onChange={(e) => { setHandle(e.target.value); saveHandle(e.target.value.trim()) }} maxLength={40} placeholder="@tucuenta" className={inputCls} />
            </Field>
          </div>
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
          <div className="flex flex-col gap-1">
            <span className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">Diseño</span>
            <Chips options={TEMPLATE_OPTIONS} value={template} onChange={setTemplate} disabled={working} />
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
            <Button onClick={download} disabled={!ready}>Descargar imagen</Button>
            {canShare && <Button variant="secondary" onClick={share} disabled={!ready}>Compartir</Button>}
          </div>
        </div>
      </div>
    </Modal>
  )
}
