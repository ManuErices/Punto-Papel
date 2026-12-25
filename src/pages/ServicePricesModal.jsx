import { useState } from 'react'
import { Modal, Button, Notice, inputCls } from '../components/ui'

// Precios de fotocopias, impresiones y enmicado. Se guardan en la nube, así
// que valen para todos los equipos.
export default function ServicePricesModal({ services, minBulkQty, onSave, onClose }) {
  const [prices, setPrices] = useState(() => Object.fromEntries(
    services.map((s) => [s.priceKey, { price: String(s.defaultPrice), ...(s.bulkPrice ? { bulk: String(s.bulkPrice) } : {}) }])
  ))
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')

  const set = (key, field, value) =>
    setPrices((prev) => ({ ...prev, [key]: { ...prev[key], [field]: value } }))

  const invalid = Object.values(prices).some((p) => Object.values(p).some((v) => !(Number(v) > 0)))

  const handleSave = async () => {
    setSaving(true); setError('')
    try {
      await onSave(Object.fromEntries(Object.entries(prices).map(([key, p]) =>
        [key, Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Number(v)]))])))
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar. Revisa la conexión e intenta de nuevo.')
      setSaving(false)
    }
  }

  return (
    <Modal title="Precios de servicios" subtitle="Precio por hoja o unidad, con IVA" onClose={onClose} locked={saving}>
      <div className="grid grid-cols-[1fr_90px_90px] gap-2 items-center">
        <span />
        <span className="text-[10px] uppercase text-center text-gray-400 dark:text-white/30">Normal</span>
        <span className="text-[10px] uppercase text-center text-gray-400 dark:text-white/30">Desde {minBulkQty}</span>
        {services.map((s) => (
          <div key={s.id} className="contents">
            <span className="text-[13px] text-gray-800 dark:text-white/80">{s.icon} {s.name}</span>
            <input type="number" min="1" aria-label={`Precio ${s.name}`} value={prices[s.priceKey].price}
              onChange={(e) => set(s.priceKey, 'price', e.target.value)} className={`${inputCls} w-full text-center`} />
            {s.bulkPrice
              ? <input type="number" min="1" aria-label={`Precio por volumen ${s.name}`} value={prices[s.priceKey].bulk}
                  onChange={(e) => set(s.priceKey, 'bulk', e.target.value)} className={`${inputCls} w-full text-center`} />
              : <span className="text-center text-gray-300 dark:text-white/20">—</span>}
          </div>
        ))}
      </div>
      <p className="text-[11px] text-gray-400 dark:text-white/30 mt-3">
        Las hojas de los anillados se cobran con el precio de impresión.
      </p>
      {error && <Notice variant="error" className="mt-3">{error}</Notice>}
      <div className="flex gap-2 mt-4">
        <Button onClick={onClose} variant="secondary" className="flex-1" disabled={saving}>Cancelar</Button>
        <Button onClick={handleSave} className="flex-1" disabled={saving || invalid}>{saving ? 'Guardando...' : 'Guardar'}</Button>
      </div>
    </Modal>
  )
}
