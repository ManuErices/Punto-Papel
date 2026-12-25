// Texto sin tildes, en minúsculas y sin espacios de más: "Lápiz  HB" → "lapiz hb"
export const normalize = (s) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')

// ¿Están todas las palabras buscadas en alguno de los campos?
// "cuad torre" encuentra "Cuaderno universitario Torre"
export function matchesSearch(term, ...fields) {
  const words = normalize(term).split(' ').filter(Boolean)
  if (words.length === 0) return true
  const text = normalize(fields.filter(Boolean).join(' '))
  return words.every((w) => text.includes(w))
}
