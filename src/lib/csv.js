// CSV que Excel en español abre directo: separado por ";" y con marca UTF-8
const cell = (value) => {
  let v = String(value ?? '')
  // Un texto que empieza con = + - @ Excel lo ejecutaría como fórmula
  if (typeof value === 'string' && /^[=+\-@\t]/.test(v)) v = `'${v}`
  return /[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export const toCSV = (rows) => rows.map((r) => r.map(cell).join(';')).join('\r\n')

export function downloadCSV(filename, rows) {
  const url = URL.createObjectURL(new Blob(['\ufeff' + toCSV(rows)], { type: 'text/csv;charset=utf-8' }))
  const a   = Object.assign(document.createElement('a'), { href: url, download: filename })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
