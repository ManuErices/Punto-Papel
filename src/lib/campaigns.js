// Calendario comercial de la librería. `brief` y `keywords` viajan a la IA:
// lo primero le da el enfoque y lo segundo sirve para elegir productos del
// inventario (se busca por comienzo de palabra, sin tildes).

const GAMES = ['juego', 'puzzle', 'puzle', 'rompecabeza', 'naipe', 'cartas', 'domino', 'ajedrez', 'ludo', 'bingo', 'jenga', 'memorice', 'loteria']
const ART   = ['tempera', 'acuarela', 'acrilico', 'oleo', 'atril', 'croquera', 'pincel', 'plasticina', 'colorear', 'marcador', 'lapices']
const LIST  = ['cuaderno', 'lapiz', 'lapices', 'goma', 'estuche', 'mochila', 'tijera', 'regla', 'pegamento', 'tempera', 'carpeta', 'archivador', 'block', 'forro']
const DIARY = ['agenda', 'planner', 'planificador', 'calendario', 'libreta', 'destacador', 'sticker', 'washi', 'bitacora']

// Los días que se mueven: n-ésimo domingo del mes (mes desde 1)
const sunday = (month, n) => (year) => {
  const first = new Date(year, month - 1, 1).getDay()
  return new Date(year, month - 1, 1 + ((7 - first) % 7) + (n - 1) * 7)
}
const day = (month, date) => (year) => new Date(year, month - 1, date)

// `to` es el último día útil para publicar; `event`, que ese día es la fecha misma
export const CAMPAIGNS = [
  { key: 'agendas', label: 'Agendas y propósitos', from: day(12, 15), to: day(1, 31), keywords: DIARY,
    brief: 'Empieza el año y la gente quiere ordenarse. Vende la sensación de partir de cero: qué tipo de agenda le sirve a cada persona, cómo llenar la primera semana, agenda con destacadores o stickers.' },
  { key: 'lista', label: 'Lista escolar anticipada', from: day(12, 26), to: day(2, 10), keywords: LIST,
    brief: 'Todavía hay stock y calma: quien compra ahora elige mejor, reparte el gasto y evita las filas. Ayuda a revisar qué se puede reutilizar y ofrece cotizar la lista por mensaje.' },
  { key: 'oficinas', label: 'Oficinas y negocios', from: day(1, 2), to: day(1, 31), keywords: ['archivador', 'resma', 'carpeta', 'corchetera', 'timbre', 'calculadora', 'sobre', 'factura', 'boleta', 'calendario'],
    brief: 'Los negocios de la zona ordenan papeles y reponen insumos en enero. Hablarle a quien administra una pyme: archivo, impresión de formularios, reposición sin perder la mañana.' },
  { key: 'verano', label: 'Verano sin pantallas', from: day(12, 26), to: day(2, 28), keywords: [...GAMES, ...ART],
    brief: 'Niños en casa y tardes largas. Juegos de mesa y manualidades como plan familiar, para vacaciones, viajes o días de calor.' },
  { key: 'clases', label: 'Vuelta a clases', from: day(2, 11), to: day(3, 20), keywords: LIST,
    brief: 'El momento más fuerte del año. Resolver rápido: lista completa en un solo lugar, lo que se olvida a última hora, forrar y marcar útiles, lo que piden los profesores la primera semana.' },
  { key: 'pruebas', label: 'Primeras pruebas', from: day(3, 21), to: day(4, 30), keywords: ['destacador', 'post', 'nota', 'cuaderno', 'ficha', 'lapiz', 'corrector', 'separador'],
    brief: 'Llegan las primeras pruebas y se acaban los primeros útiles. Trucos para estudiar y tomar apuntes, imprimir y anillar guías, reponer lo que se perdió.' },
  { key: 'libro', label: 'Día del Libro', from: day(4, 12), to: day(4, 23), event: true, keywords: ['libro', 'cuento', 'croquera', 'libreta', 'marcapagina', 'cuaderno'],
    brief: 'Los colegios celebran con disfraces, afiches y trabajos. Materiales para el afiche o el personaje, y el gusto por leer y escribir.' },
  { key: 'madre', label: 'Día de la Madre', from: day(4, 22), to: sunday(5, 2), event: true, keywords: [...DIARY, 'regalo', 'cartulina', 'lapicera', 'set', 'taza'],
    brief: 'Regalos con sentido y a mano: tarjeta hecha por los niños, libreta o agenda bonita, foto impresa. Ideas para quien no sabe qué regalar y para quien lo dejó para el final.' },
  { key: 'padre', label: 'Día del Padre', from: day(5, 28), to: sunday(6, 3), event: true, keywords: [...GAMES, 'lapicera', 'libreta', 'regalo', 'set', 'calculadora'],
    brief: 'El regalo es el rato juntos: un juego de mesa para la tarde del domingo, una libreta o un buen lápiz. Tarjeta hecha a mano.' },
  { key: 'invierno', label: 'Vacaciones de invierno', from: day(6, 18), to: day(7, 20), keywords: [...GAMES, ...ART],
    brief: 'Lluvia, frío y niños en casa. Una caja de panoramas: un juego, algo para pintar y algo para armar, según la edad.' },
  { key: 'semestre', label: 'Segundo semestre', from: day(7, 14), to: day(8, 5), keywords: LIST,
    brief: 'El estuche ya no es el mismo de marzo. Revisión de mitad de año: qué se gastó, qué se perdió y qué conviene reponer.' },
  { key: 'nino', label: 'Día del Niño', from: day(7, 22), to: sunday(8, 2), event: true, keywords: [...GAMES, ...ART, 'regalo', 'sticker'],
    brief: 'Regalos que se usan más de un día: juegos de mesa, arte y sets creativos. Ordenar las ideas por edad o por tipo de niño (el inquieto, la artista, el competitivo).' },
  { key: 'patrias', label: 'Fiestas Patrias', from: day(8, 25), to: day(9, 17), keywords: ['cartulina', 'papel', 'guirnalda', 'bandera', 'volantin', 'tempera', 'goma eva', ...GAMES],
    brief: 'Decorar la sala, la casa o el local, trabajos escolares del 18 y juegos para la sobremesa familiar.' },
  { key: 'profesor', label: 'Día del Profesor', from: day(9, 29), to: day(10, 16), event: true, keywords: [...DIARY, 'regalo', 'lapicera', 'tarjeta', 'set', 'taza'],
    brief: 'Cursos y apoderados buscan un detalle útil y con cariño. Regalos para profesoras y profesores, tarjeta firmada por el curso, ideas para juntar entre todos.' },
  { key: 'halloween', label: 'Halloween', from: day(10, 14), to: day(10, 31), event: true, keywords: ['cartulina', 'goma eva', 'tempera', 'papel', 'glitter', 'pintura', ...GAMES],
    brief: 'Disfraces y decoración hechos con materiales simples. Proyectos que se arman en una tarde.' },
  { key: 'cierre', label: 'Fin de año escolar', from: day(11, 1), to: day(12, 5), keywords: ['cartulina', 'carpeta', 'resma', 'anillo', 'tapa', 'papel', 'diploma'],
    brief: 'Trabajos finales, tesis, informes, diplomas y licenciaturas. Imprimir y anillar sin sufrir la noche anterior.' },
  { key: 'navidad', label: 'Navidad', from: day(11, 12), to: day(12, 24), event: true, keywords: [...GAMES, ...ART, ...DIARY, 'regalo', 'papel', 'set', 'tarjeta'],
    brief: 'Regalos por persona y por presupuesto, amigo secreto, juegos de mesa para la noche de Navidad, papel de regalo y tarjetas. Los últimos días, soluciones para el atrasado.' },
]

const DAY_MS = 86400000

// Las campañas en curso y las que parten dentro de `ahead` días, por cercanía
export function campaignsFor(now = new Date(), ahead = 21) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return CAMPAIGNS.flatMap((c) => {
    // El año anterior cubre las que cruzan diciembre; el siguiente, las próximas
    for (const y of [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1]) {
      const from = c.from(y)
      let to = c.to(y)
      if (to < from) to = c.to(y + 1)
      const startsIn = Math.round((from - today) / DAY_MS)
      if (today <= to && startsIn <= ahead) {
        return [{ ...c, active: startsIn <= 0, startsIn, daysLeft: Math.round((to - today) / DAY_MS) }]
      }
    }
    return []
  }).sort((a, b) => b.active - a.active || (a.active ? a.daysLeft - b.daysLeft : a.startsIn - b.startsIn))
}

// Ideas inspiradas en lo que publican papelerías y tiendas de juegos. Al elegir una se
// completan el objetivo, el formato y el encargo, y se pueden cambiar.
export const RECIPES = [
  { label: 'Preparando un pedido', goal: 'consultas', format: 'reel', focus: 'Video armando un pedido real: se junta la lista producto por producto, con los sonidos y las manos, y termina en la bolsa lista' },
  { label: 'Llegó mercadería', goal: 'vender', format: 'reel', focus: 'Video abriendo cajas y reponiendo la repisa, mostrando de cerca lo más llamativo que llegó' },
  { label: 'Se juega así', goal: 'vender', format: 'reel', focus: 'Un juego de mesa explicado en 30 segundos: para quiénes es, cómo se gana y una jugada divertida' },
  { label: '¿Qué juego llevo?', goal: 'seguidores', format: 'carrusel', focus: 'Guía para elegir un juego de mesa según con quién se juega: niños chicos, familia completa, amigos, dos personas' },
  { label: '¿Qué agenda eres?', goal: 'comunidad', format: 'carrusel', focus: 'Tipos de personas según cómo se organizan, y la agenda o libreta que le calza a cada una' },
  { label: 'Lista por curso', goal: 'consultas', format: 'carrusel', focus: 'Guía para revisar la lista escolar: qué reutilizar, qué comprar primero y qué conviene comprar de mejor calidad' },
  { label: 'La prueba del producto', goal: 'seguidores', format: 'reel', focus: 'Probar dos productos parecidos lado a lado (destacadores, lápices, pegamentos) y mostrar la diferencia de verdad' },
  { label: 'Este o este', goal: 'comunidad', format: 'historia', focus: 'Encuesta entre dos opciones con cariño por la papelería: lápiz pasta o gel, cuadro grande o chico, tapa dura o blanda' },
  { label: 'Lo salvamos a tiempo', goal: 'servicios', format: 'publicacion', focus: 'El trabajo que se entrega mañana: imprimir, fotocopiar y anillar, y qué archivo hay que mandar' },
  { label: 'Regalo por persona', goal: 'vender', format: 'carrusel', focus: 'Ideas de regalo ordenadas por persona, combinando dos o tres productos de la tienda' },
  { label: 'Detrás del mesón', goal: 'comunidad', format: 'reel', focus: 'La persona que atiende cuenta algo real del local: lo más pedido, lo más raro que han pedido, su producto favorito' },
  { label: 'Aviso a clientes', goal: 'vender', format: 'whatsapp', focus: 'Mensaje corto y personal para clientes que ya compraron, con una sola novedad' },
]
