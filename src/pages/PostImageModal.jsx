import { useState, useEffect, useRef } from 'react'
import { Modal, Button, Chips, Field, Notice, inputCls } from '../components/ui'
import { updatePost, generatePostPhoto } from '../firebase/marketing'
import {
  IMAGE_STYLES, DEFAULT_CTA, TITLE_FONT, BODY_FONT, defaultStyle, drawPost, loadImage,
} from '../lib/postImage'
import { normalize } from '../lib/text'

const STYLE_OPTIONS = Object.entries(IMAGE_STYLES).map(([key, s]) => ({ key, label: s.label }))

// Fotos de la IA ya pagadas y el color con que se hicieron: { img, style }. Para no perderlas al cerrar la ventana. Duran
// hasta recargar la página.
const aiPhotos = new Map()

export default function PostImageModal({ post, products, onClose }) {
  const canvasRef = useRef(null)
  const [text, setText]   = useState(post.imageText || post.title)
  const [style, setStyle] = useState(aiPhotos.get(post.id)?.style || post.imageStyle || defaultStyle(post.id))
  const [cta, setCta]     = useState(post.imageCta ?? DEFAULT_CTA)
  const [showPrice, setShowPrice] = useState(!post.imageNoPrice)
  const [photo, setPhoto] = useState(aiPhotos.get(post.id)?.img || null)
  const [photoStyle, setPhotoStyle] = useState(aiPhotos.get(post.id)?.style || null) // null: foto propia
  const [description, setDescription] = useState(post.visual || '')
  const [working, setWorking] = useState(false)
  const [logo, setLogo]   = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    // Sin esperar la tipografía, la primera imagen saldría con otra letra
    Promise.all([loadImage('/logo.png'), 
      ...[`800 40px ${TITLE_FONT}`, `600 40px ${BODY_FONT}`, `700 40px ${BODY_FONT}`].map((f) => document.fonts.load(f).catch(() => {}))])
      .then(([img]) => setLogo(img))
      .catch(() => setError('No se pudo cargar el logo. Revisa la conexión y vuelve a abrir esta ventana.'))
  }, [])

  useEffect(() => {
    if (logo) drawPost(canvasRef.current, { text: text.trim(), cta: cta.trim(), format: post.format, products: showPrice ? products : [], style, photo, logo })
  }, [logo, text, cta, showPrice, style, photo, products, post.format])

  const choosePhoto = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // permite volver a elegir la misma foto
    if (!file) return
    setError('')
    const url = URL.createObjectURL(file)
    try { setPhoto(await loadImage(url)); setPhotoStyle(null) }
    catch { setError('No se pudo abrir esa foto. Prueba con una en formato JPG o PNG.') }
    finally { URL.revokeObjectURL(url) }
  }

  const createPhoto = async () => {
    setWorking(true); setError('')
    try {
      const img = await loadImage(await generatePostPhoto({ description, style }))
      aiPhotos.set(post.id, { img, style })
      setPhoto(img); setPhotoStyle(style)
    } catch (err) {
      console.error(err)
      setError(`No se pudo crear la foto: ${err.message}`)
    } finally { setWorking(false) }
  }

  const removePhoto = () => { aiPhotos.delete(post.id); setPhoto(null); setPhotoStyle(null) }

  const getFile = () => new Promise((resolve, reject) => {
    const name = `${normalize(post.title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'publicacion'}.png`
    canvasRef.current.toBlob((b) => (b ? resolve(new File([b], name, { type: 'image/png' })) : reject(new Error('Imagen vacía'))), 'image/png')
  })

  // Se recuerdan los textos y el color; si falla, la imagen igual se entrega
  const remember = () => updatePost(post.id, { 
    imageText: text.trim(), imageCta: cta.trim(), imageStyle: style, imageNoPrice: !showPrice,
  }).catch(console.error)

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
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={90} rows={2}
              className={inputCls.replace('h-9', 'py-2 resize-none')} />
          </Field>
          <Field label="Invitación (abajo)">
            <input value={cta} onChange={(e) => setCta(e.target.value)} maxLength={45} className={inputCls} />
          </Field>
          {products.length > 0 && (
            <label className="flex items-center gap-2 text-[12px] text-gray-600 dark:text-white/60">
              <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
              Mostrar el precio{products.length > 1 ? ' más bajo' : ''}
            </label>
          )}
          <div className="flex flex-col gap-1">
            <span className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">Color</span>
            <Chips options={STYLE_OPTIONS} value={style} onChange={setStyle} disabled={working} />
            {photo && photoStyle && photoStyle !== style && (
              <Notice className="mt-1">Esta foto se creó para el color {IMAGE_STYLES[photoStyle].label}. Vuelve a ese color o crea otra foto.</Notice>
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
              La foto se crea sobre el color elegido, así que elígelo antes. Cada una cuesta cerca de US$0,07. Revisa que no muestre algo que no vendes.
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
