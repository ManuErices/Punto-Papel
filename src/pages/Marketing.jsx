import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../context/AuthContext'
import { subscribeProducts } from '../firebase/products'
import { subscribePosts, suggestPosts, updatePost, markPublished } from '../firebase/marketing'
import PostImageModal from './PostImageModal'
import { Card, Button, Badge, Notice, Spinner, Chips, Field, Modal, inputCls } from '../components/ui'
import { POST_FORMATS, postText, postWarnings, pricedProducts } from '../lib/marketing'
import { fmtDate, plural } from '../lib/format'

const TABS = [
  { key: 'propuesto',  label: 'Por revisar', empty: 'No hay ideas por revisar. Genera algunas arriba.' },
  { key: 'aprobado',   label: 'Aprobadas',   empty: 'Todavía no apruebas ninguna idea.' },
  { key: 'publicado',  label: 'Publicadas',  empty: 'Aquí quedará lo que vayas publicando.' },
  { key: 'descartado', label: 'Descartadas', empty: 'No has descartado ideas.' },
]

const SAVE_ERROR = 'No se pudo guardar. Revisa la conexión e intenta de nuevo.'

export default function Marketing() {
  const { user } = useAuth()
  const [posts, setPosts]       = useState(null)
  const [products, setProducts] = useState(null)
  const [tab, setTab]           = useState('propuesto')
  const [focus, setFocus]       = useState('')
  const [count, setCount]       = useState(3)
  const [working, setWorking]   = useState(false)
  const [notice, setNotice]     = useState(null) // { variant, text }
  const [editing, setEditing]   = useState(null)
  const [imaging, setImaging]   = useState(null)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    const fail = (err) => { console.error(err); setLoadError(true) }
    const unsubs = [subscribePosts(setPosts, fail), subscribeProducts(setProducts, fail)]
    return () => unsubs.forEach((u) => u())
  }, [])

  const productsById = useMemo(() => new Map((products || []).map((p) => [p.id, p])), [products])

  const imagingProducts = useMemo(() => (imaging ? pricedProducts(imaging, productsById) : []), [imaging, productsById])

  const generate = async () => {
    setWorking(true); setNotice(null)
    try {
      const { created, requested } = await suggestPosts({ focus, count })
      setTab('propuesto')
      setNotice({ variant: 'ok', text: `${plural(created, 'idea nueva', 'ideas nuevas')} por revisar.` +
        (created < requested ? ' El resto se descartó porque no calzaba con el inventario.' : '') })
    } catch (err) {
      console.error(err)
      setNotice({ variant: 'error', text: `No se pudieron generar ideas: ${err.message}` })
    } finally { setWorking(false) }
  }

  const run = async (action) => {
    setNotice(null)
    try { await action() } catch (err) {
      console.error(err)
      setNotice({ variant: 'error', text: SAVE_ERROR })
    }
  }

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text)
      setNotice({ variant: 'ok', text: 'Texto copiado. Pégalo en Instagram o Facebook junto a la imagen.' })
    } catch {
      setNotice({ variant: 'error', text: 'El navegador no dejó copiar. Selecciona el texto y cópialo a mano.' })
    }
  }

  const list = (posts || []).filter((p) => p.status === tab)
  const countOf = (key) => (posts || []).filter((p) => p.status === key).length

  return (
    <div className="flex flex-col gap-4 max-w-5xl">
      <div>
        <h1 className="text-lg font-semibold text-gray-900 dark:text-white">Marketing</h1>
        <p className="text-[12px] text-gray-400 dark:text-white/30 mt-0.5">
          Ideas para redes sociales según tu stock y tus ventas. Tú decides cuáles publicar.
        </p>
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <Field label="Encargo (opcional)" className="flex-1">
            <input value={focus} onChange={(e) => setFocus(e.target.value)} maxLength={300} disabled={working}
              placeholder="Ej: vuelta a clases, o 10% en cuadernos esta semana" className={inputCls} />
          </Field>
          <Field label="Cuántas">
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={working} className={inputCls}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <Button onClick={generate} disabled={working} className="h-9">
            {working ? 'Generando...' : 'Generar ideas'}
          </Button>
        </div>
        {working && <p role="status" className="text-[11px] text-gray-400 dark:text-white/30 mt-2">Puede tardar un par de minutos.</p>}
      </Card>

      {notice && <Notice variant={notice.variant}>{notice.text}</Notice>}
      {loadError && <Notice variant="error">No se pudieron cargar los datos. Revisa la conexión y recarga la página.</Notice>}

      <Chips value={tab} onChange={setTab}
        options={TABS.map((t) => ({ key: t.key, label: posts ? `${t.label} (${countOf(t.key)})` : t.label }))} />

      {!posts || !products ? (!loadError && <Spinner />) : list.length === 0 ? (
        <Card><p className="text-center py-8 text-[13px] text-gray-400 dark:text-white/30">{TABS.find((t) => t.key === tab).empty}</p></Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {list.map((p) => (
            <PostCard key={p.id} post={p} productsById={productsById}
              onEdit={() => setEditing(p)} onImage={() => setImaging(p)} onCopy={copy}
              onStatus={(status) => run(() => updatePost(p.id, { status }))}
              onPublished={(text) => run(() => markPublished(p.id, text, user.uid))} />
          ))}
        </div>
      )}

      {editing && <EditModal post={editing} onClose={() => setEditing(null)} />}
      {imaging && <PostImageModal post={imaging} products={imagingProducts} onClose={() => setImaging(null)} />}
    </div>
  )
}

function PostCard({ post, productsById, onEdit, onImage, onCopy, onStatus, onPublished }) {
  const published = post.status === 'publicado'
  const text      = published ? post.publishedText : postText(post, productsById)
  const warnings  = published ? [] : postWarnings(post, productsById)

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-[13px] font-medium text-gray-900 dark:text-white">{post.title}</h2>
        <Badge>{POST_FORMATS[post.format] || post.format}</Badge>
      </div>
      <p className="text-[12px] whitespace-pre-wrap break-words rounded-xl p-3 bg-black/[0.03] dark:bg-white/[0.04] text-gray-700 dark:text-white/70">{text}</p>
      {post.visual && <Detail label="Foto o video">{post.visual}</Detail>}
      {post.reason && <Detail label="Por qué">{post.reason}</Detail>}
      {warnings.length > 0 && <Notice>{warnings.join(' · ')}</Notice>}

      <div className="flex flex-wrap gap-2 mt-auto">
        {post.status === 'propuesto' && <>
          <Button onClick={() => onStatus('aprobado')}>Aprobar</Button>
          <Button variant="secondary" onClick={onImage}>Ver imagen</Button>
          <Button variant="secondary" onClick={onEdit}>Editar</Button>
          <Button variant="secondary" onClick={() => onStatus('descartado')}>Descartar</Button>
        </>}
        {post.status === 'aprobado' && <>
          <Button onClick={() => onCopy(text)}>Copiar texto</Button>
          <Button variant="secondary" onClick={onImage}>Crear imagen</Button>
          <Button variant="secondary" onClick={() => onPublished(text)}>Ya la publiqué</Button>
          <Button variant="secondary" onClick={onEdit}>Editar</Button>
          <Button variant="secondary" onClick={() => onStatus('propuesto')}>Devolver</Button>
        </>}
        {post.status === 'descartado' && <Button variant="secondary" onClick={() => onStatus('propuesto')}>Recuperar</Button>}
        {published && <>
          <span className="text-[11px] text-gray-400 dark:text-white/30 self-center">Publicada el {fmtDate(post.publishedAt)}</span>
          <Button variant="secondary" onClick={() => onStatus('aprobado')}>Aún no la publico</Button>
        </>}
      </div>
    </Card>
  )
}

function Detail({ label, children }) {
  return (
    <p className="text-[11px] text-gray-500 dark:text-white/40">
      <b className="font-medium text-gray-700 dark:text-white/60">{label}:</b> {children}
    </p>
  )
}

function EditModal({ post, onClose }) {
  const [form, setForm] = useState({
    title: post.title, caption: post.caption,
    hashtags: (post.hashtags || []).join(' '), hidePrices: Boolean(post.hidePrices),
  })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const save = async () => {
    setSaving(true); setError('')
    try {
      await updatePost(post.id, {
        title: form.title.trim(), caption: form.caption.trim(), hidePrices: form.hidePrices,
        hashtags: form.hashtags.split(/[\s,#]+/).filter(Boolean),
      })
      onClose()
    } catch (err) {
      console.error(err)
      setError(SAVE_ERROR)
      setSaving(false)
    }
  }

  return (
    <Modal title="Editar idea" onClose={onClose} locked size="max-w-lg">
      <div className="flex flex-col gap-3">
        <Field label="Nombre de la idea"><input value={form.title} onChange={set('title')} className={inputCls} /></Field>
        <Field label="Texto">
          <textarea value={form.caption} onChange={set('caption')} rows={8}
            className={inputCls.replace('h-9', 'py-2 resize-y')} />
        </Field>
        <Field label="Hashtags"><input value={form.hashtags} onChange={set('hashtags')} className={inputCls} /></Field>
        {post.productIds?.length > 0 && (
          <label className="flex items-center gap-2 text-[12px] text-gray-600 dark:text-white/60">
            <input type="checkbox" checked={!form.hidePrices}
              onChange={(e) => setForm((f) => ({ ...f, hidePrices: !e.target.checked }))} />
            Agregar los productos con su precio del inventario
          </label>
        )}
        {error && <Notice variant="error">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={save} disabled={saving || !form.title.trim() || !form.caption.trim()}>
            {saving ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
