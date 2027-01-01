// Cada módulo tiene su color, como los separadores de un cuaderno.
// colors: del más oscuro (donde va el texto blanco) al más claro
const SECTIONS = {
  '/':             ['#003a70', '#1668c4', '#14a3b8'],
  '/pos':          ['#b93c07', '#f06010', '#f7a53b'],
  '/inventario':   ['#005e55', '#008f7d', '#3fc5a0'],
  '/compras':      ['#8f4a00', '#c97a06', '#f2b632'],
  '/proveedores':  ['#8c1747', '#cf3a72', '#f58a7d'],
  '/tesoreria':    ['#175c2c', '#2f9346', '#9cc93f'],
  '/importar-sii': ['#2c3a56', '#4f6488', '#7fa0c4'],
  '/reportes':     ['#43237f', '#7440cf', '#d16bd1'],
  '/marketing':    ['#a3201b', '#e04a3a', '#f9a03f'],
  '/usuarios':     ['#0c4f66', '#1786a8', '#56c0cf'],
}

export const sectionGradient = (path) => `linear-gradient(120deg, ${(SECTIONS[path] || SECTIONS['/']).join(', ')})`

// Variables que usan las piezas de ui/panels.jsx (ver index.css)
export const sectionVars = (path) => {
  const [, mid] = SECTIONS[path] || SECTIONS['/']
  return { '--sec': mid, '--sec-gradient': sectionGradient(path) }
}
