import { useState } from 'react'
import { inputCls } from './ui'
import { matchesSearch } from '../lib/text'

// Buscador de productos: se escribe parte del nombre o el código y se elige.
// `value` es el id del producto elegido.
export default function ProductPicker({ products, value, onChange, placeholder = 'Buscar producto por nombre o código...' }) {
  const [term, setTerm]   = useState(null) // null = no se está buscando
  const [index, setIndex] = useState(0)
  const selected = products.find((p) => p.id === value)
  const options  = term === null ? [] : products.filter((p) => matchesSearch(term, p.name, p.barcode)).slice(0, 8)

  const choose = (p) => { onChange(p.id); setTerm(null); setIndex(0) }

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(i + 1, options.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); const p = options.find((o) => o.barcode === term?.trim()) || options[index]; if (p) choose(p) }
    else if (e.key === 'Escape' && term !== null) { e.stopPropagation(); setTerm(null) }
  }

  return (
    <div className="relative w-full">
      <input role="combobox" aria-expanded={term !== null} aria-label="Producto"
        value={term ?? (selected ? `${selected.name} — stock ${selected.stock}` : '')}
        placeholder={placeholder}
        onFocus={() => { setTerm(''); setIndex(0) }}
        onChange={(e) => { setTerm(e.target.value); setIndex(0) }}
        onKeyDown={handleKeyDown}
        onBlur={() => setTerm(null)}
        className={`${inputCls} w-full`} />
      {term !== null && (
        <div role="listbox" className="absolute z-20 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-xl shadow-lg
          bg-white dark:bg-[#1c1c2b] border border-black/[0.1] dark:border-white/[0.12]">
          {options.length === 0 && <p className="px-3 py-3 text-[12px] text-gray-400 dark:text-white/30">Sin resultados</p>}
          {options.map((p, i) => (
            // mousedown: el clic llegaría después del blur, con la lista ya cerrada
            <button key={p.id} type="button" role="option" aria-selected={i === index}
              onMouseDown={(e) => { e.preventDefault(); choose(p); e.currentTarget.closest('.relative').querySelector('input').blur() }}
              className={`w-full flex justify-between gap-3 px-3 py-2 text-left text-[12px] text-gray-800 dark:text-white/80 ${
                i === index ? 'bg-indigo-500/10' : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'}`}>
              <span>{p.name}</span>
              <span className="shrink-0 text-gray-400 dark:text-white/30">stock {p.stock}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
