import { useState, useRef, useEffect } from 'react'
import { applyStockTake } from '../firebase/products'
import { Card, Button, Modal, Notice, Chips, inputCls } from '../components/ui'
import { matchesSearch } from '../lib/text'
import { plural } from '../lib/format'

const REASONS = ['Conteo físico', 'Merma / deterioro', 'Robo o pérdida', 'Uso interno', 'Error de conteo anterior']
const DRAFT = 'pp-inventariado'
const readDraft = () => {
  try { return JSON.parse(localStorage.getItem(DRAFT)) || {} } catch { return {} }
}
const isCounted = (c) => c && c.value !== ''

// Inventariado: nada cambia en el stock hasta aplicar el conteo al final.
// counts = { [productId]: { value, base } }, donde base es el stock que decía
// el sistema al empezar a contar ese producto.
export default function StockTake({ products, userId, onClose, onApplied }) {
  const [counts, setCounts]     = useState(readDraft)
  const [code, setCode]         = useState('')
  const [search, setSearch]     = useState('')
  const [onlyDiff, setOnlyDiff] = useState('all')
  const [last, setLast]         = useState(null) // { ok, text } del último escaneo
  const [confirming, setConfirming] = useState(null) // 'apply' | 'cancel'
  const [reason, setReason]     = useState(REASONS[0])
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')
  const codeRef = useRef(null)

  // El conteo se guarda en el equipo por si se cierra la página a medias
  useEffect(() => { localStorage.setItem(DRAFT, JSON.stringify(counts)) }, [counts])
  useEffect(() => { codeRef.current?.focus() }, [])

  const countable = products.filter((p) => p.unit !== 'servicio')
  const counted   = countable.filter((p) => isCounted(counts[p.id]))
  const diffOf    = (p) => (isCounted(counts[p.id]) ? Number(counts[p.id].value) - counts[p.id].base : 0)
  const changed   = counted.filter((p) => diffOf(p) !== 0)

  const setCount = (p, value) =>
    setCounts((prev) => ({ ...prev, [p.id]: { value: value.replace(/\D/g, '').slice(0, 5), base: prev[p.id]?.base ?? (p.stock || 0) } }))

  const handleScan = (e) => {
    if (e.key !== 'Enter' || !code.trim()) return
    const p = countable.find((x) => x.barcode === code.trim())
    if (p) {
      const n = (Number(counts[p.id]?.value) || 0) + 1
      setCount(p, String(n))
      setLast({ ok: true, text: `${p.name}: ${n}` })
    } else {
      setLast({ ok: false, text: `Ningún producto tiene el código ${code.trim()}` })
    }
    setCode('')
  }

  const visible = countable.filter((p) =>
    matchesSearch(search, p.name, p.category, p.barcode) &&
    (onlyDiff === 'all' ||
     (onlyDiff === 'pending' && !isCounted(counts[p.id])) ||
     (onlyDiff === 'diff' && diffOf(p) !== 0)))

  const finish = () => { localStorage.removeItem(DRAFT); onClose() }

  const handleApply = async () => {
    setSaving(true); setError('')
    try {
      await applyStockTake(
        changed.map((p) => ({ id: p.id, base: counts[p.id].base, counted: Number(counts[p.id].value) })),
        { reason, userId }
      )
      localStorage.removeItem(DRAFT)
      onApplied(changed.length)
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar el inventariado. El conteo sigue aquí: revisa la conexión e intenta de nuevo.')
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">Inventariado</h1>
          <p className="text-xs text-gray-400 dark:text-white/30 mt-0.5">
            {counted.length} de {countable.length} contados · {plural(changed.length, 'diferencia')}
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => (counted.length > 0 ? setConfirming('cancel') : finish())} variant="secondary">Cancelar</Button>
          <Button onClick={() => setConfirming('apply')} disabled={counted.length === 0}>Finalizar</Button>
        </div>
      </div>

      <Card>
        <label htmlFor="conteo" className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-white/30">
          Escanea cada unidad — cada disparo suma 1
        </label>
        <input id="conteo" ref={codeRef} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={handleScan}
          placeholder="Listo para escanear..." autoComplete="off" className={`${inputCls} w-full h-11 mt-1`} />
        {last && <Notice variant={last.ok ? 'ok' : 'error'} className="mt-2 text-[14px] font-medium">{last.text}</Notice>}
        <p className="text-[11px] text-gray-400 dark:text-white/30 mt-2">
          También puedes escribir la cantidad en la lista. El stock no cambia hasta que presiones Finalizar, y lo que no cuentes queda igual.
        </p>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar producto..."
          className={`${inputCls} w-full sm:w-64`} />
        <Chips value={onlyDiff} onChange={setOnlyDiff} options={[
          { key: 'all', label: 'Todos' }, { key: 'pending', label: 'Sin contar' }, { key: 'diff', label: 'Con diferencia' },
        ]} />
      </div>

      <Card className="p-0 overflow-hidden">
        {visible.length === 0 && <p className="text-sm text-gray-400 dark:text-white/25 text-center py-10">Sin productos que mostrar</p>}
        {visible.map((p) => {
          const c = counts[p.id]
          const diff = diffOf(p)
          return (
            <div key={p.id} className="flex items-center gap-3 px-4 py-2.5 border-b border-black/[0.04] dark:border-white/[0.04] last:border-none">
              <div className="flex-1 min-w-0">
                <p className="text-[13px] text-gray-900 dark:text-white">{p.name}</p>
                <p className="text-[11px] text-gray-400 dark:text-white/30">Sistema: {c?.base ?? p.stock}</p>
              </div>
              {diff !== 0 && (
                <span className={`text-[12px] font-semibold tabular-nums ${diff > 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                  {diff > 0 ? '+' : ''}{diff}
                </span>
              )}
              <input inputMode="numeric" aria-label={`Contado ${p.name}`} value={c?.value ?? ''} placeholder="—"
                onChange={(e) => setCount(p, e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && codeRef.current?.focus()}
                className={`${inputCls} w-20 text-center tabular-nums`} />
            </div>
          )
        })}
      </Card>

      {confirming === 'cancel' && (
        <Modal title="¿Descartar el conteo?" onClose={() => setConfirming(null)} size="max-w-sm">
          <p className="text-[13px] text-gray-600 dark:text-white/60">
            Se perderán las cantidades de {plural(counted.length, 'producto')}. El stock no cambió.
          </p>
          <div className="flex gap-2 mt-4">
            <Button onClick={() => setConfirming(null)} variant="secondary" className="flex-1">Seguir contando</Button>
            <Button onClick={finish} className="flex-1">Descartar</Button>
          </div>
        </Modal>
      )}

      {confirming === 'apply' && (
        <Modal title="Finalizar inventariado" onClose={() => setConfirming(null)} locked={saving}
          subtitle={`${plural(counted.length, 'producto')} contados, ${plural(changed.length, 'diferencia')}`}>
          {changed.length === 0 ? (
            <Notice variant="ok">Todo cuadra: no hay cambios que guardar.</Notice>
          ) : (
            <>
              <div className="max-h-[35vh] overflow-y-auto mb-4">
                {changed.map((p) => (
                  <div key={p.id} className="flex justify-between gap-3 py-1.5 text-[12px] border-b border-black/[0.04] dark:border-white/[0.04]">
                    <span className="text-gray-800 dark:text-white/80">{p.name}</span>
                    <span className="tabular-nums shrink-0 text-gray-500 dark:text-white/50">
                      {counts[p.id].base} → <b className={diffOf(p) > 0 ? 'text-emerald-500' : 'text-red-500'}>{counts[p.id].value}</b>
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-white/40 mb-1.5">Motivo</p>
              <Chips value={reason} onChange={setReason} options={REASONS.map((r) => ({ key: r, label: r }))} />
            </>
          )}
          {error && <Notice variant="error" className="mt-3">{error}</Notice>}
          <div className="flex gap-2 mt-4">
            <Button onClick={() => setConfirming(null)} variant="secondary" className="flex-1" disabled={saving}>Volver</Button>
            <Button onClick={changed.length > 0 ? handleApply : finish} className="flex-1" disabled={saving}>
              {saving ? 'Guardando...' : changed.length > 0 ? 'Guardar cambios' : 'Terminar'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
