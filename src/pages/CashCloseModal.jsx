import { useState } from 'react'
import { Modal, Button, Notice, Field, inputCls } from '../components/ui'
import { fmt, fmtTime } from '../lib/format'

const DENOMINATIONS = [20000, 10000, 5000, 2000, 1000, 500, 100, 50, 10]

export default function CashCloseModal({ expectedCash, previousClose, onConfirm, onCancel }) {
  const [mode, setMode]     = useState('count') // 'count' = por billetes | 'total' = monto directo
  const [counts, setCounts] = useState({})
  const [total, setTotal]   = useState('')
  const [notes, setNotes]   = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')

  const touched = mode === 'count' ? Object.values(counts).some((v) => v !== '') : total !== ''
  const actual  = mode === 'count' ? DENOMINATIONS.reduce((a, d) => a + d * (Number(counts[d]) || 0), 0) : Number(total) || 0
  const diff    = actual - expectedCash

  const handleConfirm = async () => {
    setSaving(true); setError('')
    try {
      const used = Object.fromEntries(Object.entries(counts).filter(([, v]) => Number(v) > 0).map(([d, v]) => [d, Number(v)]))
      await onConfirm(actual, notes, mode === 'count' ? used : null)
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar el cierre. Revisa la conexión e intenta de nuevo.')
      setSaving(false)
    }
  }

  return (
    <Modal title="Cierre de caja" subtitle="Cuenta el efectivo que hay en la caja" onClose={onCancel} locked={saving || touched}>
      {previousClose && (
        <Notice className="mb-3">
          Hoy ya se cerró la caja a las {fmtTime(previousClose.createdAt)} (contado: {fmt(previousClose.actualCash)}). Si continúas quedará un segundo cierre.
        </Notice>
      )}
      <div className="flex items-center justify-between px-4 py-3 mb-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
        <span className="text-[12px] text-gray-500 dark:text-white/40">Esperado en caja</span>
        <span className="text-[16px] font-semibold text-gray-900 dark:text-white tabular-nums">{fmt(expectedCash)}</span>
      </div>

      {mode === 'count' ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
          {DENOMINATIONS.map((d) => (
            <label key={d} className="flex items-center justify-between gap-2 text-[13px] text-gray-700 dark:text-white/70 tabular-nums">
              {fmt(d)}
              <input inputMode="numeric" value={counts[d] ?? ''} placeholder="0" aria-label={`Cantidad de ${fmt(d)}`}
                onChange={(e) => setCounts({ ...counts, [d]: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                className={`${inputCls} w-20 text-center`} />
            </label>
          ))}
        </div>
      ) : (
        <input type="number" min="0" autoFocus value={total} onChange={(e) => setTotal(e.target.value)}
          placeholder="Total en efectivo" aria-label="Total en efectivo" className={`${inputCls} h-10 w-full`} />
      )}
      <button onClick={() => { setMode(mode === 'count' ? 'total' : 'count'); setTotal(''); setCounts({}) }}
        className="mt-2 text-[12px] font-medium text-indigo-500 dark:text-indigo-400">
        {mode === 'count' ? 'Escribir el total directamente' : 'Contar por billetes y monedas'}
      </button>

      {touched && (
        <div className={`mt-3 px-4 py-3 rounded-xl text-[13px] ${
          diff === 0 ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            : diff > 0 ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400' : 'bg-red-500/10 text-red-500 dark:text-red-400'}`}>
          <div className="flex justify-between"><span>Contado</span><span className="tabular-nums">{fmt(actual)}</span></div>
          <div className="flex justify-between font-semibold mt-0.5">
            <span>{diff === 0 ? 'Cuadra perfecto' : diff > 0 ? 'Sobra' : 'Falta'}</span>
            {diff !== 0 && <span className="tabular-nums">{fmt(Math.abs(diff))}</span>}
          </div>
        </div>
      )}
      <Field label="Notas (opcional)" className="mt-3">
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej: quedan $10.000 de fondo para mañana" className={inputCls} />
      </Field>
      {error && <Notice variant="error" className="mt-3">{error}</Notice>}
      <div className="flex gap-2 mt-4">
        <Button onClick={onCancel} variant="secondary" className="flex-1" disabled={saving}>Cancelar</Button>
        <Button onClick={handleConfirm} disabled={!touched || saving} className="flex-1">{saving ? 'Guardando...' : 'Registrar cierre'}</Button>
      </div>
    </Modal>
  )
}
