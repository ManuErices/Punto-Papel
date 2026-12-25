import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { consultarRCV, getRCVImports, saveRCVItems, importRCVDoc, isCreditNote, bringsStock } from '../firebase/rcv'
import { getProducts } from '../firebase/products'
import { getSettings } from '../firebase/settings'
import { useAuth } from '../context/AuthContext'
import { Card, Button, Badge, Notice, Stat, Field, inputCls } from '../components/ui'
import { fmt, fmtDate, plural } from '../lib/format'
import { decodeXML, parseDTEs, isSameDTE } from '../lib/dteParser'
import { DEFAULT_TARGET_MARGIN } from '../lib/pricing'
import ReceiveModal from './ReceiveModal'

const MESES = [
  'Enero','Febrero','Marzo','Abril','Mayo','Junio',
  'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre',
]

const DTE_TIPOS = {
  33: 'Factura Electrónica',
  34: 'Factura Exenta',
  56: 'Nota de Débito',
  61: 'Nota de Crédito',
}

const signedTotal = (d) => (isCreditNote(d) ? -1 : 1) * Math.abs(d.montoTotal || 0)

function ItemsTable({ items }) {
  return (
    <div className="mt-3 rounded-xl overflow-x-auto border border-black/[0.07] dark:border-white/[0.07]">
      <table className="w-full min-w-[460px] text-[12px] text-gray-700 dark:text-white/70">
        <thead>
          <tr className="border-b border-black/[0.07] dark:border-white/[0.07]">
            {['Producto', 'Código', 'Cant.', 'Precio unit.', 'Total'].map((h) => (
              <th key={h} className="text-left text-[10px] uppercase tracking-wide text-gray-400 dark:text-white/30 px-3 py-2 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <tr key={i} className="border-b border-black/[0.04] dark:border-white/[0.04] last:border-none tabular-nums">
              <td className="px-3 py-2">{item.nombre}</td>
              <td className="px-3 py-2 text-[11px]">{item.codigo || '—'}</td>
              <td className="px-3 py-2">{item.cantidad}</td>
              <td className="px-3 py-2">{fmt(item.precioUnit)}</td>
              <td className="px-3 py-2 font-medium">{fmt(item.montoItem)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function DocCard({ doc, busy, onImport, onOpen }) {
  const [expanded, setExpanded] = useState(false)
  const credit = isCreditNote(doc)
  const stock  = bringsStock(doc)

  return (
    <div className={`rounded-2xl border p-4 ${doc.importado
      ? 'border-black/[0.05] dark:border-white/[0.05] opacity-70'
      : 'border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-white/[0.03]'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-[13px] font-medium text-gray-900 dark:text-white">{doc.razonSocial}</p>
            <Badge variant={credit ? 'low' : 'default'}>{DTE_TIPOS[doc.tipo] || `Tipo ${doc.tipo}`}</Badge>
            {doc.importado && <Badge variant="ok">Importado</Badge>}
          </div>
          <p className="text-[11px] text-gray-400 dark:text-white/30 mt-1">
            Folio {doc.folio} · {doc.fechaEmision} · RUT {doc.rutEmisor}
            {doc.importado && ` · importado el ${fmtDate(doc.importadoAt)}`}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-[15px] font-semibold text-gray-900 dark:text-white tabular-nums">{fmt(signedTotal(doc))}</p>
          <p className="text-[10px] text-gray-400 dark:text-white/30">Neto: {fmt(doc.montoNeto)}</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap mt-3">
        <p className="text-[11px] text-gray-500 dark:text-white/40 flex-1 min-w-[200px]">
          {doc.importado ? ''
            : credit ? 'Se descuenta del total comprado. Si devolviste mercadería, ajusta su stock en Inventario.'
            : stock ? 'Al importar revisas a qué producto se suma cada línea antes de tocar el stock.'
            : Number(doc.tipo) === 56 ? 'Se suma al total comprado. No mueve stock.'
            : 'Sin XML: solo se registra el monto, sin sumar stock. Sube su XML para cargar los productos.'}
        </p>
        <div className="flex items-center gap-3">
          {doc.items?.length > 0 && (
            <button onClick={() => setExpanded((v) => !v)} className="text-[12px] text-indigo-500 dark:text-indigo-400">
              {expanded ? 'Ocultar productos' : `Ver ${plural(doc.items.length, 'producto')}`}
            </button>
          )}
          {doc.importado
            ? doc.purchaseId && <button onClick={() => onOpen(doc.purchaseId)} className="text-[12px] text-indigo-500 dark:text-indigo-400">Ver compra →</button>
            : (
              <Button onClick={() => onImport(doc)} disabled={!!busy} variant={stock ? 'primary' : 'secondary'}>
                {busy === doc.id ? 'Importando...' : credit ? 'Registrar descuento' : stock ? 'Importar y recibir' : 'Registrar solo el monto'}
              </Button>
            )}
        </div>
      </div>
      {expanded && <ItemsTable items={doc.items} />}
    </div>
  )
}

export default function RCVImport() {
  const { user }                = useAuth()
  const navigate                = useNavigate()
  const now                     = new Date()
  const [year, setYear]         = useState(now.getFullYear())
  const [month, setMonth]       = useState(now.getMonth() + 1)
  const [result, setResult]     = useState(null) // { periodo, label, docs }
  const [loading, setLoading]   = useState(false)
  const [busy, setBusy]         = useState('')   // id del documento, o 'xml'
  const [message, setMessage]   = useState(null) // { variant, lines }
  const [receiving, setReceiving] = useState(null) // { purchase, products, targetMargin }
  const fileRef = useRef(null)

  const say = (variant, ...lines) => setMessage({ variant, lines })

  const handleConsultar = async (forzar = false) => {
    const periodo = `${year}-${String(month).padStart(2, '0')}`
    const label   = `${MESES[month - 1]} ${year}`
    setLoading(true); setMessage(null)
    try {
      // Lo ya consultado queda guardado; se vuelve al SII solo si no hay nada
      // o si se pide actualizar, para traer documentos nuevos del mes
      let docs = forzar ? [] : await getRCVImports(periodo)
      if (docs.length === 0) {
        await consultarRCV(periodo)
        docs = await getRCVImports(periodo)
      }
      setResult({ periodo, label, docs })
    } catch (err) {
      console.error(err)
      say('error', `No se pudo consultar el SII: ${err.message}`)
    } finally {
      setLoading(false)
    }
  }

  const refresh = async () => {
    const docs = await getRCVImports(result.periodo)
    setResult((prev) => ({ ...prev, docs }))
  }

  const handleFiles = async (e) => {
    const files = [...e.target.files]
    e.target.value = '' // permite volver a elegir el mismo archivo
    if (files.length === 0) return
    setBusy('xml'); setMessage(null)
    const problems = []
    let matched = 0
    for (const file of files) {
      try {
        for (const dte of parseDTEs(decodeXML(await file.arrayBuffer()))) {
          const target = result.docs.find((d) => isSameDTE(d, dte))
          if (!target) problems.push(`${file.name}: el folio ${dte.folio} de ${dte.razonSocial} no está en ${result.label}`)
          else if (target.importado) problems.push(`${file.name}: el folio ${dte.folio} ya estaba importado`)
          else { await saveRCVItems(target.id, dte.items); matched++ }
        }
      } catch (err) {
        console.error(err)
        problems.push(`${file.name}: ${err.message}`)
      }
    }
    try { await refresh() } catch (err) { console.error(err) }
    say(problems.length > 0 ? 'warn' : 'ok', `${plural(matched, 'factura')} con sus productos cargados.`, ...problems)
    setBusy('')
  }

  const handleImport = async (rcvDoc) => {
    setBusy(rcvDoc.id); setMessage(null)
    try {
      const purchase = await importRCVDoc(rcvDoc, user.uid)
      if (purchase.status === 'pendiente') {
        const [products, cfg] = await Promise.all([getProducts(), getSettings().catch(() => ({}))])
        setReceiving({ purchase, products, targetMargin: cfg.targetMargin ?? DEFAULT_TARGET_MARGIN })
      } else {
        say('ok', purchase.status === 'credito'
          ? `Descuento de ${fmt(-purchase.total)} registrado en las compras a ${purchase.supplier}.`
          : `Compra a ${purchase.supplier} registrada por ${fmt(purchase.total)}, sin mover stock.`)
      }
      await refresh()
    } catch (err) {
      console.error(err)
      say('error', `No se pudo completar la importación: ${err.message}`)
    } finally {
      setBusy('')
    }
  }

  const docs     = result?.docs || []
  const pending  = docs.filter((d) => !d.importado)
  const imported = docs.filter((d) => d.importado)

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">Importar desde SII</h1>
        <p className="text-xs text-gray-400 dark:text-white/30 mt-0.5">Facturas y notas que te emitieron tus proveedores</p>
      </div>

      <Card>
        <div className="flex items-end gap-3 flex-wrap">
          <Field label="Mes">
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={inputCls}>
              {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </Field>
          <Field label="Año">
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={inputCls}>
              {Array.from({ length: now.getFullYear() - 2024 + 1 }, (_, i) => 2024 + i).map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </Field>
          <Button onClick={() => handleConsultar()} disabled={loading}>{loading ? 'Consultando SII...' : `Consultar ${MESES[month - 1]} ${year}`}</Button>
          {result && <Button onClick={() => handleConsultar(true)} disabled={loading} variant="secondary">Actualizar desde SII</Button>}
          {pending.length > 0 && (
            <>
              <Button onClick={() => fileRef.current?.click()} disabled={busy === 'xml'} variant="secondary">
                {busy === 'xml' ? 'Leyendo...' : 'Subir XML (uno o varios)'}
              </Button>
              <input ref={fileRef} type="file" accept=".xml,text/xml" multiple onChange={handleFiles} className="hidden" data-testid="xml" />
            </>
          )}
        </div>
      </Card>

      {message && (
        <Notice variant={message.variant}>
          {message.lines.map((l, i) => <p key={i}>{l}</p>)}
        </Notice>
      )}

      {!result && !loading && (
        <Card><p className="text-sm text-gray-400 dark:text-white/25 text-center py-10">Elige un mes y presiona Consultar</p></Card>
      )}

      {result && docs.length === 0 && (
        <Card><p className="text-sm text-gray-400 dark:text-white/25 text-center py-8">No hay facturas de compra en el SII para {result.label}</p></Card>
      )}

      {docs.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Stat label="Por importar" value={pending.length} gradient="linear-gradient(135deg,#1e1b4b,#312e81)" />
          <Stat label="Total por importar" value={fmt(pending.reduce((a, d) => a + signedTotal(d), 0))} hint="descontando notas de crédito" gradient="linear-gradient(135deg,#451a03,#78350f)" />
          <Stat label="Ya importados" value={imported.length} gradient="linear-gradient(135deg,#064e3b,#065f46)" />
        </div>
      )}

      {[['Por importar', pending], ['Ya importados', imported]].map(([title, list]) => list.length > 0 && (
        <div key={title} className="flex flex-col gap-2">
          <p className="text-[11px] uppercase tracking-widest text-gray-400 dark:text-white/25">{title} ({list.length})</p>
          {list.map((d) => <DocCard key={d.id} doc={d} busy={busy} onImport={handleImport} onOpen={(id) => navigate(`/compras?orden=${id}`)} />)}
        </div>
      ))}

      {receiving && (
        <ReceiveModal {...receiving} userId={user.uid}
          onClose={() => { setReceiving(null); say('warn', 'La factura quedó en Compras como pendiente. El stock no ha cambiado: recíbela desde ahí cuando quieras.') }}
          onReceived={(r) => { setReceiving(null); say('ok', `Factura recibida: stock actualizado en ${plural(r.received.length, 'producto')}.`) }} />
      )}
    </div>
  )
}
