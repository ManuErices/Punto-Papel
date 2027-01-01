import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getSuppliers, addSupplier, updateSupplier, deleteSupplier, registerSupplier } from '../firebase/suppliers'
import { getPurchases } from '../firebase/purchases'
import { Button, Badge, Notice, Spinner, inputCls } from '../components/ui'
import { Page, Panel, Kpi, KpiGrid, Delta, Row, Segmented, DataTable, LinkButton } from '../components/ui/panels'
import { ColumnChart } from '../components/charts'
import { fmt, fmtDate, fmtShort, fmtNum, plural } from '../lib/format'
import { matchesSearch, normalize } from '../lib/text'
import { purchasesByMonth, purchasesBySupplier, lastYearOf, supplierProducts } from '../lib/analysis'
import { linkSuppliers, findSupplier } from '../lib/supplierLinks'
import { PURCHASE_STATUS, isOpenPurchase, purchasesTotal } from '../lib/purchaseStatus'

const CATEGORIES = [
  'Útiles escolares', 'Papelería', 'Insumos de impresión',
  'Tecnología', 'Libros', 'Artículos de oficina', 'Otro',
]

const EMPTY = { name: '', contact: '', phone: '', email: '', category: '', notes: '' }

// Número en formato internacional para WhatsApp. En Chile se suele anotar sin
// el código de país: "9 1234 5678" → "56912345678"
function whatsappNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^0+/, '')
  if (digits.length === 9 && digits.startsWith('9')) return `56${digits}`
  return digits.length >= 11 ? digits : null
}

const INITIALS_COLORS = [
  'linear-gradient(135deg,#0b4f9e,#1f8ad6)',
  'linear-gradient(135deg,#0891b2,#0e7490)',
  'linear-gradient(135deg,#059669,#065f46)',
  'linear-gradient(135deg,#d97706,#92400e)',
  'linear-gradient(135deg,#dc2626,#991b1b)',
  'linear-gradient(135deg,#7c3aed,#4c1d95)',
]

function supplierColor(name) {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return INITIALS_COLORS[Math.abs(hash) % INITIALS_COLORS.length]
}

function initials(name) {
  return name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
}

function Avatar({ name }) {
  return (
    <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white text-[12px] font-semibold shrink-0" style={{ background: supplierColor(name) }}>
      {initials(name)}
    </div>
  )
}

function SupplierDetail({ supplier: s, navigate, onBack, onEdit, onDelete }) {
  const products = supplierProducts(s.history)
  const phone    = whatsappNumber(s.phone)
  const data     = [['Contacto', s.contact], ['Teléfono', s.phone], ['Correo', s.email], ['RUT', s.rut], ['Notas', s.notes]].filter(([, v]) => v)
  const links    = [
    phone && ['WhatsApp', `https://wa.me/${phone}`],
    s.phone && ['Llamar', `tel:${s.phone.replace(/[^\d+]/g, '')}`],
    s.email && ['Correo', `mailto:${s.email}`],
  ].filter(Boolean)
  return (
    <div className="flex flex-col gap-4 min-w-0">
      <LinkButton onClick={onBack} className="lg:hidden self-start">← Volver a la lista</LinkButton>
      <Panel>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={s.name} />
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">{s.name}</h2>
              {s.category && <p className="text-[12px] text-gray-500 dark:text-white/50">{s.category}</p>}
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <LinkButton onClick={onEdit}>{s.unregistered ? 'Completar ficha' : 'Editar'}</LinkButton>
            {!s.unregistered && <button onClick={onDelete} className="text-[12px] font-medium text-red-600 dark:text-red-400 hover:underline">Eliminar</button>}
          </div>
        </div>
        {s.unregistered && <Notice className="mb-4">Lo agregamos desde tus compras. Completa su ficha para guardar teléfono, correo y notas.</Notice>}
        {data.length > 0 && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 mb-4">
            {data.map(([label, val]) => (
              <div key={label} className={label === 'Notas' ? 'sm:col-span-2' : ''}>
                <dt className="text-[11px] text-gray-500 dark:text-white/50">{label}</dt>
                <dd className="text-[13px] text-gray-800 dark:text-white/85 break-words">{val}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => navigate(`/compras?nueva=${encodeURIComponent(s.name)}`)}>+ Nueva orden</Button>
          {links.map(([label, href]) => (
            <a key={label} href={href} {...(label === 'WhatsApp' ? { target: '_blank', rel: 'noreferrer' } : {})}
              className="px-3 py-2 rounded-xl text-[12px] font-medium bg-black/[0.04] dark:bg-white/[0.06] text-gray-700 dark:text-white/70 border border-black/[0.08] dark:border-white/[0.08]">
              {label}
            </a>
          ))}
        </div>
      </Panel>

      {s.count === 0 ? <Panel empty="Sin compras registradas a este proveedor" /> : (
        <>
          <Panel title="Compras por mes" subtitle={`${fmt(s.total)} en ${plural(s.count, 'orden', 'órdenes')} desde que lo registras`}>
            <ColumnChart height={190} label="Compras por mes" format={fmt} formatAxis={fmtShort} points={purchasesByMonth(s.history)}
              series={[{ name: 'Comprado', color: 'var(--chart-1)' }]} />
          </Panel>
          <Panel flush title="Qué le compras" subtitle="El cambio compara el costo por unidad de las dos últimas compras" empty={products.length === 0 && 'Sin detalle de productos'}>
            <DataTable rows={products} rowKey={(p) => p.key} pageSize={8} minWidth={500} initialSort={{ key: 'total', desc: true }} columns={[
              { key: 'name', label: 'Producto', sort: (p) => p.name, render: (p) => (
                <div className="max-w-[120px] sm:max-w-[240px]"><p className="truncate text-gray-900 dark:text-white" title={p.name}>{p.name}</p><p className="text-[11px] text-gray-500 dark:text-white/50">{plural(p.times, 'compra')}</p></div>
              ) },
              { key: 'units', label: 'Unidades', num: true, wide: true, sort: (p) => p.units, render: (p) => fmtNum(p.units) },
              { key: 'cost', label: 'Último costo', num: true, sort: (p) => p.cost, render: (p) => (p.cost ? fmt(p.cost) : '—') },
              { key: 'delta', label: 'Cambio', num: true, sort: (p) => p.delta, render: (p) => (p.delta === null ? '—' : <Delta value={p.delta} invert />) },
              { key: 'total', label: 'Total', num: true, wide: true, sort: (p) => p.total, render: (p) => <span className="font-medium text-gray-900 dark:text-white">{fmt(p.total)}</span> },
            ]} />
          </Panel>
          <Panel title="Historial de compras">
            {s.history.slice(0, 20).map((p) => (
              <Row key={p.id} onClick={() => navigate(`/compras?orden=${p.id}`)}
                title={`${plural(p.items?.length || 0, 'producto')}${p.notes ? ` · ${p.notes}` : ''}`} detail={fmtDate(p.createdAt)}
                value={fmt(p.total || 0)} valueDetail={<Badge variant={PURCHASE_STATUS[p.status]?.variant || 'default'}>{PURCHASE_STATUS[p.status]?.label || p.status}</Badge>} />
            ))}
          </Panel>
        </>
      )}
    </div>
  )
}

export default function Suppliers() {
  const navigate                      = useNavigate()
  const [params, setParams]           = useSearchParams()
  const [formError, setFormError]     = useState('')
  const [suppliers, setSuppliers]     = useState([])
  const [purchases, setPurchases]     = useState([])
  const [search, setSearch]           = useState('')
  const [order, setOrder]             = useState('total') // total | last | name
  const [showForm, setShowForm]       = useState(false)
  const [editing, setEditing]         = useState(null) // el proveedor de la lista
  const [form, setForm]               = useState(EMPTY)
  const [saving, setSaving]           = useState(false)
  const [loading, setLoading]         = useState(true)
  const [loadError, setLoadError]     = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)

  const setSelected = (s) => setParams(s ? { id: s.id } : {}, { replace: true })

  const load = async () => {
    try {
      const [s, p] = await Promise.all([getSuppliers(), getPurchases()])
      setSuppliers(s)
      setPurchases(p)
    } catch (err) {
      setLoadError(true)
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const rows = linkSuppliers(suppliers, purchases)
  const filtered = rows.filter((s) => matchesSearch(search, s.name, s.category, s.contact, s.rut))
    .sort((a, b) => (order === 'name' ? 0 : b[order] - a[order]) || a.name.localeCompare(b.name, 'es'))
  const maxTotal = Math.max(1, ...rows.map((s) => s.total))
  const detail   = findSupplier(rows, params.get('id'))

  const year      = lastYearOf(purchases)
  const yearTotal = purchasesTotal(year)
  const ranking   = purchasesBySupplier(year)
  const top3      = ranking.slice(0, 3).reduce((a, s) => a + s.value, 0)
  const active    = rows.filter((s) => s.last > Date.now() - 90 * 86400000).length
  const open      = purchases.filter(isOpenPurchase)

  const openNew = () => {
    setForm(EMPTY); setEditing(null); setFormError(''); setShowForm(true)
  }

  const openEdit = (s) => {
    setForm({
      name: s.name, contact: s.contact || '', phone: s.phone || '',
      email: s.email || '', category: s.category || '', notes: s.notes || '',
    })
    setEditing(s); setFormError(''); setShowForm(true)
  }

  const handleSave = async () => {
    const data = { ...form, name: form.name.trim() }
    if (!data.name) return
    if (suppliers.some((s) => s.id !== editing?.id && normalize(s.name) === normalize(data.name))) {
      setFormError('Ya existe un proveedor con ese nombre')
      return
    }
    setSaving(true); setFormError('')
    try {
      if (editing?.unregistered) setSelected({ id: await registerSupplier(data, editing.history) })
      else if (editing) await updateSupplier(editing.id, data, editing.name, editing.history)
      else await addSupplier(data)
      setShowForm(false); setEditing(null)
      await load()
    } catch (err) {
      console.error(err)
      setFormError('No se pudo guardar. Revisa la conexión e intenta de nuevo.')
    } finally { setSaving(false) }
  }

  const handleDelete = (id, name, hasOrders) =>
    setDeleteConfirm({ id, name, hasOrders })

  const confirmDelete = async () => {
    if (!deleteConfirm) return
    await deleteSupplier(deleteConfirm.id)
    if (detail?.id === deleteConfirm.id) setSelected(null)
    setDeleteConfirm(null)
    await load()
  }

  return (
    <Page title="Proveedores" subtitle={plural(rows.length, 'proveedor', 'proveedores')}
      actions={<Button onClick={openNew}>+ Nuevo proveedor</Button>}>

      {loadError ? <Notice variant="error">No se pudieron cargar los proveedores. Revisa la conexión y recarga la página.</Notice>
        : loading ? <Spinner className="h-64" /> : (
          <>
            <KpiGrid>
              <Kpi icon="money" label="Comprado en 12 meses" value={fmt(yearTotal)} hint="a todos los proveedores" />
              <Kpi icon="people" label="Activos" value={active} hint="con compras en los últimos 90 días" />
              <Kpi icon="truck" label="Pedidos por recibir" value={open.length} hint={open.length > 0 ? fmt(purchasesTotal(open)) : 'nada pendiente'}
                onClick={open.length > 0 ? () => navigate('/compras?estado=abiertas') : undefined} />
              <Kpi icon="star" label="Tus 3 principales" value={yearTotal > 0 ? `${Math.round((top3 / yearTotal) * 100)}%` : '—'} hint="de lo que compras" />
            </KpiGrid>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-4 items-start">
              <Panel flush className={detail ? 'hidden lg:block' : ''}>
                <div className="flex flex-wrap items-center gap-2 p-4">
                  <input type="text" placeholder="Buscar proveedor o contacto..." aria-label="Buscar proveedor" value={search}
                    onChange={(e) => setSearch(e.target.value)} className={`${inputCls} flex-1 min-w-[180px]`} />
                  <Segmented label="Ordenar" value={order} onChange={setOrder}
                    options={[{ key: 'total', label: 'Más comprado' }, { key: 'last', label: 'Reciente' }, { key: 'name', label: 'A-Z' }]} />
                </div>
                {filtered.length === 0 && (
                  <p className="text-[13px] text-gray-500 dark:text-white/50 text-center py-10">{search ? 'Sin resultados' : 'Aún no hay proveedores. Aparecen solos al registrar una compra, o crea el primero.'}</p>
                )}
                <div className="lg:max-h-[720px] overflow-y-auto">
                  {filtered.map((s) => (
                    <button key={s.id} onClick={() => setSelected(detail?.id === s.id ? null : s)} aria-pressed={detail?.id === s.id}
                      className={`w-full text-left flex items-center gap-3 px-4 py-3 border-t border-black/[0.05] dark:border-white/[0.06] transition-colors ${
                        detail?.id === s.id ? 'bg-indigo-500/[0.08]' : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.03]'}`}>
                      <Avatar name={s.name} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="text-[13px] font-medium text-gray-900 dark:text-white truncate">{s.name}</p>
                          <p className="text-[13px] font-medium text-gray-900 dark:text-white tabular-nums shrink-0">{s.total > 0 ? fmt(s.total) : '—'}</p>
                        </div>
                        <div className="h-1 my-1.5">
                          <div className="h-full rounded-r" style={{ width: `${(Math.max(0, s.total) / maxTotal) * 100}%`, background: 'var(--chart-1)' }} />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-white/50">
                          <span className="truncate">{[s.unregistered ? 'sin ficha' : s.category, s.last ? `última compra ${new Date(s.last).toLocaleDateString('es-CL')}` : 'sin compras'].filter(Boolean).join(' · ')}</span>
                          {s.pending > 0 && <span className="shrink-0 whitespace-nowrap"><Badge variant="low">{plural(s.pending, 'pendiente')}</Badge></span>}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </Panel>

              {detail ? <SupplierDetail key={detail.id} supplier={detail} navigate={navigate} onBack={() => setSelected(null)}
                onEdit={() => openEdit(detail)} onDelete={() => handleDelete(detail.id, detail.name, detail.count > 0)} />
                : <Panel className="hidden lg:block" empty="Elige un proveedor para ver qué le compras, cómo cambian sus precios y su historial" />}
            </div>
          </>
        )}

      {/* MODAL — form */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.65)' }}>
          <div className="w-full max-w-md bg-white dark:bg-[#121a2b] rounded-2xl
            border border-black/[0.08] dark:border-white/[0.1] p-6">

            <h2 className="text-base font-semibold text-gray-900 dark:text-white mb-5">
              {!editing ? 'Nuevo proveedor' : editing.unregistered ? 'Completar ficha' : 'Editar proveedor'}
            </h2>

            <div className="flex flex-col gap-3">
              {/* Name */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">
                  Nombre *
                </label>
                <input type="text" value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ej: Distribuidora Dimeiggs"
                  className="h-9 rounded-lg px-3 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
                    border border-black/[0.08] dark:border-white/[0.08]
                    text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25
                    focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
              </div>

              {/* Category */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">
                  Categoría
                </label>
                <select value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="h-9 rounded-lg px-3 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
                    border border-black/[0.08] dark:border-white/[0.08]
                    text-gray-900 dark:text-white
                    focus:outline-none focus:ring-2 focus:ring-indigo-500/30">
                  <option value="">Sin categoría</option>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              {/* Contact + phone */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">
                    Contacto
                  </label>
                  <input type="text" value={form.contact}
                    onChange={(e) => setForm({ ...form, contact: e.target.value })}
                    placeholder="Nombre vendedor"
                    className="h-9 rounded-lg px-3 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
                      border border-black/[0.08] dark:border-white/[0.08]
                      text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25
                      focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">
                    Teléfono
                  </label>
                  <input type="tel" value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+56 9 1234 5678"
                    className="h-9 rounded-lg px-3 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
                      border border-black/[0.08] dark:border-white/[0.08]
                      text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25
                      focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
                </div>
              </div>

              {/* Email */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">
                  Email
                </label>
                <input type="email" value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="ventas@proveedor.cl"
                  className="h-9 rounded-lg px-3 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
                    border border-black/[0.08] dark:border-white/[0.08]
                    text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25
                    focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
              </div>

              {/* Notes */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40">
                  Notas
                </label>
                <textarea value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Condiciones de pago, monto mínimo, días de despacho..."
                  rows={2}
                  className="rounded-lg px-3 py-2 text-[13px] bg-black/[0.04] dark:bg-white/[0.05]
                    border border-black/[0.08] dark:border-white/[0.08]
                    text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/25
                    focus:outline-none focus:ring-2 focus:ring-indigo-500/30 resize-none" />
              </div>
            </div>

            {formError && <Notice variant="error" className="mt-4">{formError}</Notice>}
            <div className="flex gap-2 mt-5">
              <Button onClick={() => { setShowForm(false); setEditing(null) }} variant="secondary" className="flex-1">
                Cancelar
              </Button>
              <Button onClick={handleSave} disabled={saving || !form.name.trim()} className="flex-1">
                {saving ? 'Guardando...' : 'Guardar'}
              </Button>
            </div>
          </div>
        </div>
      )}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.75)' }}>
          <div className="w-full max-w-sm bg-white dark:bg-[#121a2b] rounded-2xl
            border border-black/[0.08] dark:border-white/[0.1] p-6">
            <div className="flex items-start gap-3 mb-5">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0
                bg-red-500/15 text-red-500 text-lg">✕</div>
              <div>
                <h3 className="text-[14px] font-semibold text-gray-900 dark:text-white">¿Eliminar proveedor?</h3>
                <p className="text-[12px] text-gray-500 dark:text-white/40 mt-1">
                  <span className="font-medium text-gray-700 dark:text-white/70">{deleteConfirm.name}</span>
                  {' '}será eliminado permanentemente.
                </p>
                {deleteConfirm.hasOrders && (
                  <p className="text-[11px] text-amber-500 dark:text-amber-400 mt-2 bg-amber-500/10 rounded-lg px-2 py-1.5">
                    ⚠ Se borran sus datos de contacto y notas. Como tiene compras, seguirá en la lista con su historial.
                  </p>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setDeleteConfirm(null)}
                className="flex-1 h-9 rounded-xl text-[12px] font-medium
                  bg-black/[0.04] dark:bg-white/[0.05]
                  text-gray-600 dark:text-white/50
                  border border-black/[0.08] dark:border-white/[0.08]">
                Cancelar
              </button>
              <button onClick={confirmDelete}
                className="flex-1 h-9 rounded-xl text-[12px] font-medium text-white"
                style={{ background: 'linear-gradient(135deg,#ef4444,#dc2626)' }}>
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}

    </Page>
  )
}
