import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../context/AuthContext'
import { subscribeProducts } from '../firebase/products'
import { subscribePosts, suggestPosts, updatePost, markPublished, subscribeBusiness, saveBusiness } from '../firebase/marketing'
import PostImageModal from './PostImageModal'
import { Card, Button, Badge, Notice, Spinner, Chips, Field, Modal, inputCls } from '../components/ui'
import { POST_FORMATS, POST_GOALS, postText, postWarnings, pricedProducts } from '../lib/marketing'
import { campaignsFor, RECIPES } from '../lib/campaigns'
import { fmtDate, plural } from '../lib/format'

const TABS = [
  { key: 'propuesto',  label: 'Por revisar', empty: 'No hay ideas por revisar. Genera algunas arriba.' },
  { key: 'aprobado',   label: 'Aprobadas',   empty: 'Todavía no apruebas ninguna idea.' },
  { key: 'publicado',  label: 'Publicadas',  empty: 'Aquí quedará lo que vayas publicando.' },
  { key: 'descartado', label: 'Descartadas', empty: 'No has descartado ideas.' },
]

// La IA lee esta respuesta la próxima vez (OUTCOMES en functions/marketing.js)
const RESULTS = [
  { key: 'bien', label: 'Sí, harto' }, { key: 'normal', label: 'Algo' }, { key: 'mal', label: 'No' },
]

const campaignLabel = (c) => {
  if (!c.active) return `${c.label} (en ${plural(c.startsIn, 'día', 'días')})`
  return c.event ? `${c.label} (${c.daysLeft === 0 ? 'hoy' : `faltan ${plural(c.daysLeft, 'día', 'días')}`})` : c.label
}

const SAVE_ERROR = 'No se pudo guardar. Revisa la conexión e intenta de nuevo.'

export default function Marketing() {
  const { user } = useAuth()
  const [posts, setPosts]       = useState(null)
  const [products, setProducts] = useState(null)
  const [tab, setTab]           = useState('propuesto')
  const [focus, setFocus]       = useState('')
  const [offer, setOffer]       = useState('')
  const [goal, setGoal]         = useState('')
  const [format, setFormat]     = useState('')
  const [campaign, setCampaign] = useState('') // '': las de la fecha
  const campaigns = useMemo(() => campaignsFor(), [])
  const [business, setBusiness] = useState(null)
  const [editingBusiness, setEditingBusiness] = useState(false)
  const [count, setCount]       = useState(3)
  const [working, setWorking]   = useState(false)
  const [notice, setNotice]     = useState(null) // { variant, text }
  const [editing, setEditing]   = useState(null)
  const [imaging, setImaging]   = useState(null)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    const fail = (err) => { console.error(err); setLoadError(true) }
    const unsubs = [subscribePosts(setPosts, fail), subscribeProducts(setProducts, fail), subscribeBusiness(setBusiness, fail)]
    return () => unsubs.forEach((u) => u())
  }, [])

  const productsById = useMemo(() => new Map((products || []).map((p) => [p.id, p])), [products])

  const imagingProducts = useMemo(() => (imaging ? pricedProducts(imaging, productsById) : []), [imaging, productsById])

  const generate = async () => {
    setWorking(true); setNotice(null)
    try {
      const { created, requested } = await suggestPosts({
        focus, offer, goal, format, count,
        campaigns: campaigns.filter((c) => (campaign ? c.key === campaign : c.active))
          .map(({ label, brief, keywords, active }) => ({ label, brief, keywords, active })),
      })
      setTab('propuesto')
      setNotice({ variant: 'ok', text: `${plural(created, 'idea nueva', 'ideas nuevas')} por revisar.` +
        (created < requested ? ' El resto se descartó porque no calzaba con el inventario o prometía algo que no indicaste.' : '') })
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
        <h1 className="text-lg font-semibold text-gray-900 dark:text-white">Marketing</h1>
        <p className="text-[12px] text-gray-400 dark:text-white/30 mt-0.5">
          Ideas para redes sociales según tu stock y tus ventas. Tú decides cuáles publicar.
        </p>
        </div>
        <Button variant="secondary" onClick={() => setEditingBusiness(true)} disabled={!business}>Datos del negocio</Button>
      </div>

      {business && !BUSINESS.some((f) => business[f.key]) && (
        <Notice>Completa los datos del negocio para que los textos digan cosas concretas: horario, WhatsApp, precios de impresión.</Notice>
      )}

      <Card>
        <div className="flex flex-col gap-1 mb-3">
          <span className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">Campaña</span>
          <Chips value={campaign} onChange={setCampaign} disabled={working}
            options={[{ key: '', label: 'Según la fecha' }, ...campaigns.map((c) => ({ key: c.key, label: campaignLabel(c) }))]} />
          {campaign && <p className="text-[11px] text-gray-500 dark:text-white/40 mt-1">{campaigns.find((c) => c.key === campaign).brief}</p>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Promoción vigente (opcional)">
            <input value={offer} onChange={(e) => setOffer(e.target.value)} maxLength={500} disabled={working}
              placeholder="Ej: 10% en la lista escolar completa, hasta el 31 de enero" className={inputCls} />
            {offer.trim() && !/hasta|\bdel?\b.*\bal\b|solo (hoy|este|el)|agotar/i.test(offer) && (
              <span className="text-[11px] text-amber-600 dark:text-amber-400">Agrega hasta cuándo dura: la ley pide informar las condiciones y el plazo.</span>
            )}
          </Field>
          <Field label="Tema o encargo (opcional)">
            <input value={focus} onChange={(e) => setFocus(e.target.value)} maxLength={300} disabled={working}
              placeholder="Ej: vuelta a clases, para mamás con varios hijos" className={inputCls} />
          </Field>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_5rem_auto] sm:items-end gap-3 mt-3">
          <Field label="Objetivo">
            <select value={goal} onChange={(e) => setGoal(e.target.value)} disabled={working} className={inputCls}>
              <option value="">Variado</option>
              {Object.entries(POST_GOALS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Formato">
            <select value={format} onChange={(e) => setFormat(e.target.value)} disabled={working} className={inputCls}>
              <option value="">Variado</option>
              {Object.entries(POST_FORMATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Cuántas">
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={working} className={inputCls}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <Button onClick={generate} disabled={working} className="h-9 self-end">
            {working ? 'Generando...' : 'Generar ideas'}
          </Button>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-[12px] font-medium text-gray-700 dark:text-white/60">Ideas para librerías y tiendas de juegos</summary>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {RECIPES.map((r) => (
              <button key={r.label} type="button" disabled={working} title={r.focus}
                onClick={() => { setGoal(r.goal); setFormat(r.format); setFocus(r.focus); setCount(1) }}
                className="px-3 py-1.5 rounded-xl text-[12px] border bg-black/[0.03] dark:bg-white/[0.04] border-black/[0.08] dark:border-white/[0.1] text-gray-700 dark:text-white/70 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-50">
                {r.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-gray-500 dark:text-white/40 mt-2">Elige una y se completan el tema, el objetivo y el formato.</p>
        </details>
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
              onOffer={(text) => { setOffer(text); window.scrollTo({ top: 0, behavior: 'smooth' }); setNotice({ variant: 'ok', text: 'Quedó como promoción vigente. Ajústala, revisa tu margen y genera ideas nuevas.' }) }}
              onStatus={(status) => run(() => updatePost(p.id, { status }))}
              onResult={(result) => run(() => updatePost(p.id, { result }))}
              onPublished={(text) => run(() => markPublished(p.id, text, user.uid))} />
          ))}
        </div>
      )}

      {editing && <EditModal post={editing} onClose={() => setEditing(null)} />}
      {editingBusiness && <BusinessModal business={business} onClose={() => setEditingBusiness(false)} />}
      {imaging && <PostImageModal business={business || {}} post={imaging} products={imagingProducts} onClose={() => setImaging(null)} />}
    </div>
  )
}

function PostCard({ post, productsById, onEdit, onImage, onCopy, onOffer, onStatus, onResult, onPublished }) {
  const published = post.status === 'publicado'
  const text      = published ? post.publishedText : postText(post, productsById)
  const warnings  = published ? [] : postWarnings(post, productsById)

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-[13px] font-medium text-gray-900 dark:text-white">{post.title}</h2>
        <div className="flex flex-wrap justify-end gap-1">
          {POST_GOALS[post.goal] && <Badge>{POST_GOALS[post.goal]}</Badge>}
          <Badge>{POST_FORMATS[post.format] || post.format}</Badge>
        </div>
      </div>
      <p className="text-[12px] whitespace-pre-wrap break-words rounded-xl p-3 bg-black/[0.03] dark:bg-white/[0.04] text-gray-700 dark:text-white/70">{text}</p>
      {post.slides?.length > 0 && (
        <details className="text-[11px] text-gray-500 dark:text-white/40">
          <summary className="cursor-pointer font-medium text-gray-700 dark:text-white/60">
            {post.format === 'reel' ? `Guion del video (${post.slides.length} escenas)` : `Láminas después de la portada (${post.slides.length})`}
          </summary>
          <ol className="list-decimal pl-4 mt-1.5 flex flex-col gap-1">
            {post.slides.map((s, i) => <li key={i}><b className="font-medium text-gray-700 dark:text-white/60">{s.title}</b> {s.text}</li>)}
          </ol>
        </details>
      )}
      {post.visual && <Detail label="Foto">{post.visual}</Detail>}
      {post.reason && <Detail label="Por qué">{post.reason}</Detail>}
      {!published && post.offerIdea && (
        <div className="rounded-xl p-3 bg-indigo-500/[0.06] flex flex-col items-start gap-2">
          <Detail label="Promoción que podrías ofrecer">{post.offerIdea}</Detail>
          <Button variant="secondary" onClick={() => onOffer(post.offerIdea)}>Usar esta promoción</Button>
        </div>
      )}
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
          <div className="w-full flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-gray-500 dark:text-white/40">¿Trajo mensajes o ventas?</span>
            <Chips options={RESULTS} value={post.result} onChange={onResult} />
          </div>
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
    title: post.title, caption: post.caption, callToAction: post.callToAction || '',
    hashtags: (post.hashtags || []).join(' '), hidePrices: Boolean(post.hidePrices),
  })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const save = async () => {
    setSaving(true); setError('')
    try {
      await updatePost(post.id, {
        title: form.title.trim(), caption: form.caption.trim(), callToAction: form.callToAction.trim(), hidePrices: form.hidePrices,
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
        <Field label="Llamado a la acción"><input value={form.callToAction} onChange={set('callToAction')} className={inputCls} /></Field>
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

// Lo que la IA puede afirmar del negocio. Las claves están también en
// functions/marketing.js (BUSINESS_FIELDS).
const BUSINESS = [
  { key: 'instagram', label: 'Instagram', placeholder: '@tucuenta' },
  { key: 'whatsapp',  label: 'WhatsApp', placeholder: '+56 9 ...' },
  { key: 'address',   label: 'Dirección' },
  { key: 'hours',     label: 'Horario', placeholder: 'Ej: lunes a viernes de 9 a 19, sábado de 10 a 14' },
  { key: 'services',  label: 'Servicios y precios', long: true, placeholder: 'Ej: impresión blanco y negro desde $50, anillado en el momento, armamos listas escolares' },
  { key: 'strengths', label: 'Qué los diferencia', long: true, placeholder: 'Ej: reciben archivos por WhatsApp, tienen los útiles que piden los colegios de la zona' },
]

function BusinessModal({ business, onClose }) {
  const [form, setForm]     = useState(() => Object.fromEntries(BUSINESS.map((f) => [f.key, business[f.key] || ''])))
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')

  const save = async () => {
    setSaving(true); setError('')
    try {
      await saveBusiness(Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()])))
      onClose()
    } catch (err) { console.error(err); setError(SAVE_ERROR); setSaving(false) }
  }

  return (
    <Modal title="Datos del negocio" onClose={onClose} locked size="max-w-lg">
      <div className="flex flex-col gap-3">
        <p className="text-[12px] text-gray-500 dark:text-white/40">
          La IA solo puede ofrecer lo que esté escrito aquí o en la promoción. Pon únicamente lo que cumples siempre.
        </p>
        {BUSINESS.map(({ key, label, placeholder, long }) => {
          const props = { value: form[key], placeholder, maxLength: long ? 600 : 120, onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })) }
          return (
            <Field key={key} label={label}>
              {long ? <textarea {...props} rows={3} className={inputCls.replace('h-9', 'py-2 resize-y')} /> : <input {...props} className={inputCls} />}
            </Field>
          )
        })}
        {error && <Notice variant="error">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={save} disabled={saving}>{saving ? 'Guardando...' : 'Guardar'}</Button>
        </div>
      </div>
    </Modal>
  )
}
