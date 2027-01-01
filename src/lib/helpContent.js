// Textos de ayuda por pantalla. `admin`: la sección solo aplica a administradores.
export const HELP_CONTENT = {
  '/': {
    title: 'Dashboard — Resumen del negocio',
    sections: [
      { heading: '¿Qué veo aquí?', text: 'Un resumen de cómo va el negocio hoy y en la semana. Las ventas de hoy aparecen solas a medida que se cobran; el resto se actualiza cada pocos minutos.' },
      { heading: 'Pendientes', text: 'Lo que conviene resolver: abrir la caja, recibir pedidos, poner precios o reponer stock. Tócalo para ir directo.' },
      { heading: 'Las tarjetas', items: [
        'Ventas hoy — total vendido, comparado con el mismo día de la semana pasada hasta esta misma hora',
        'Efectivo en caja — lo que debería haber en el cajón, contando el fondo de apertura',
        'Ticket promedio — cuánto gasta cada cliente en promedio',
      ] },
      { heading: 'La meta del día', text: 'La fija un administrador y se ve en todos los equipos.' },
      { heading: 'El gráfico semanal', text: 'Compara los últimos 7 días con los 7 anteriores. Pasa el mouse o toca una barra para ver el monto.' },
    ],
  },
  '/pos': {
    title: 'Punto de venta — Cómo cobrar',
    sections: [
      { heading: 'Paso a paso para cobrar', items: [
        '1. Escanea el código de barras del producto',
        '2. Si no tiene código, búscalo por nombre en el segundo campo',
        '3. Escribe la cantidad o ajústala con los botones + y –',
        '4. Elige cómo paga: Efectivo, Débito, Crédito, Transferencia o Mixto',
        '5. En efectivo, toca el monto que te dio (o escríbelo) para ver el vuelto',
        '6. Presiona el botón morado "Cobrar"',
        '7. Imprime el comprobante si el cliente lo pide',
      ] },
      { heading: 'Pago mixto', text: 'Si paga una parte con cada medio, elige Mixto y escribe cuánto va en cada uno. Lo que sobre se da como vuelto del efectivo.' },
      { heading: 'Dejar una venta en espera', text: 'Si el cliente fue a buscar algo más, usa "En espera" para atender al siguiente y retómala después. El carrito también se conserva si cambias de pantalla.' },
      { heading: 'Atajos de teclado', items: [
        'F2 — salta al buscador de productos',
        'F9 (o Ctrl + Enter; en Mac ⌘ + Enter) — cobra la venta',
        'Esc — cierra la ventana abierta, o limpia la búsqueda y vuelve al lector',
        'Enter — busca el código escrito, o agrega el producto si la búsqueda dejó uno solo',
      ] },
      { heading: 'Si el producto no aparece', text: 'No está en el inventario. Avísale a quien administra para que lo ingrese con su precio y stock.' },
      { heading: 'Descuentos', text: 'Puedes poner un descuento por producto (columna "%") o uno general para toda la venta, abajo del carrito.' },
      { heading: 'Precios de fotocopias e impresiones', admin: true, text: 'Se cambian con "⚙ Precios", arriba de los servicios rápidos.' },
    ],
  },
  '/inventario': {
    title: 'Inventario — Los productos del negocio',
    sections: [
      { heading: 'Buscar y ordenar', text: 'Busca por nombre, categoría o código (las tildes no importan). Usa los botones para ver solo stock bajo, sin precio o sin código, y toca el título de una columna para ordenar.' },
      { heading: 'Cómo agregar un producto', admin: true, items: [
        '1. Presiona "+ Agregar producto"',
        '2. Escribe el nombre y escanea el código de barras',
        '3. Pon el costo: la app te sugiere un precio de venta',
        '4. Pon el precio, el stock y el stock mínimo (al llegar ahí aparece la alerta)',
        '5. Presiona "Guardar"',
      ] },
      { heading: 'Hacer inventariado', items: [
        '1. Presiona "Hacer inventariado"',
        '2. Escanea cada unidad (cada disparo suma 1) o escribe la cantidad contada',
        '3. Presiona "Finalizar", revisa las diferencias y elige el motivo',
        'Nada cambia hasta que confirmas. Si se cierra la página, el conteo sigue en ese equipo. Lo que se venda mientras cuentas se respeta.',
      ] },
      { heading: 'Historial', text: 'Muestra cada venta, compra, ajuste y anulación que movió el stock de un producto.' },
      { heading: 'Los colores del stock', items: ['Verde — hay suficiente', 'Amarillo — stock bajo', 'Rojo — queda muy poco o nada'] },
      { heading: 'El margen', admin: true, text: 'Es la parte del precio que queda después del costo. Con 40%, de cada $100 quedan $40 (con IVA). Amarillo es menos de 20%; rojo es que se vende bajo el costo.' },
    ],
  },
  '/compras': {
    title: 'Compras — Pedidos a proveedores',
    sections: [
      { heading: 'Cómo crear una orden', items: [
        '1. Presiona "+ Nueva orden"',
        '2. Elige el proveedor, o escribe uno nuevo y se creará solo',
        '3. Busca cada producto por nombre o código, y pon cantidad y costo',
        '4. Presiona "Crear orden". Si falta algo, te dice qué',
      ] },
      { heading: 'Pedido sugerido', text: 'Arma la orden con lo que está bajo o se va a acabar pronto según lo vendido en 30 días, agrupado por el proveedor al que se le compró la última vez.' },
      { heading: 'Cuando llega la mercadería', items: [
        '1. Presiona "Recibir" en la orden',
        '2. Corrige cuánto llegó de cada producto y revisa los precios de venta',
        '3. Si falta algo, elige si llegará después o si se cierra la orden así',
        '4. Presiona "Confirmar recepción": se suma el stock y puedes imprimir las etiquetas',
      ] },
      { heading: 'Los gráficos', text: 'Cuánto compraste cada mes y a quién. Toca un proveedor para ir a su ficha. Desde una orden también puedes ir con "Ver proveedor".' },
      { heading: 'Cancelar una orden', text: 'Abre la orden y presiona "Cancelar orden". Solo se puede si aún no llega nada.' },
      { heading: 'Margen para sugerir precios', text: 'Con ese porcentaje la app calcula los precios de venta sugeridos.' },
    ],
  },
  '/proveedores': {
    title: 'Proveedores — Con quién compramos',
    sections: [
      { heading: 'Cómo agregar un proveedor', items: [
        '1. Presiona "+ Nuevo proveedor"',
        '2. Escribe el nombre y, si los tienes, contacto, teléfono y correo',
        '3. En "Notas" pon lo importante, como el pedido mínimo',
        'También se crean solos al usarlos en una compra o al importar del SII.',
      ] },
      { heading: 'Proveedores sin ficha', text: 'Los que solo aparecen en tus compras también están en la lista. Con "Completar ficha" guardas su contacto y sus compras quedan vinculadas.' },
      { heading: 'Contactar y pedir', text: 'Desde la ficha puedes escribir por WhatsApp, llamar, enviar un correo o crear una orden.' },
      { heading: 'Historial', text: 'Muestra qué le compras, si sus precios subieron o bajaron entre las dos últimas compras, y las órdenes. Toca una orden para abrirla. Si cambias el nombre del proveedor, el historial se conserva.' },
    ],
  },
  '/tesoreria': {
    title: 'Tesorería — El dinero del negocio',
    sections: [
      { heading: 'Abrir la caja', text: 'Al empezar el día anota con cuánto efectivo parte el cajón.' },
      { heading: 'Registrar un gasto o ingreso', items: [
        '1. En el panel derecho elige "Egreso" o "Ingreso"',
        '2. Escribe el monto y de qué se trata',
        '3. Elige con qué medio se pagó y, si es gasto, la categoría',
        '4. Presiona "Registrar". Las ventas se anotan solas',
      ] },
      { heading: 'Saldo por medio de pago', text: 'Separa efectivo, débito, crédito y transferencia. Solo el efectivo está en el cajón.' },
      { heading: 'Buscar y exportar', text: 'Busca un movimiento por concepto o una venta por producto o número, y descarga los movimientos para Excel. Con 7 días o más aparece el gráfico de entradas y salidas.' },
      { heading: 'Cerrar la caja', text: 'Cuenta los billetes y monedas: la app suma y te dice si cuadra, sobra o falta. Si ya se cerró hoy, te avisa.' },
      { heading: 'Ver lo que se vendió', text: 'Toca una venta en "Movimientos" o en "Ventas" para ver sus productos, el total y cómo se pagó.' },
      { heading: 'Anular una venta', text: 'Abre la venta y presiona anular. Devuelve el stock y la venta queda tachada en la lista.' },
    ],
  },
  '/reportes': {
    title: 'Reportes — Cómo va el negocio',
    sections: [
      { heading: 'El período', text: 'Elige desde Hoy hasta Este año, o tus propias fechas. Las flechas comparan con el período anterior equivalente: el mes pasado con el mes previo, este año con los mismos días del año pasado.' },
      { heading: 'Resumen', text: 'Cómo van las ventas contra el período anterior y lo más importante en palabras. Toca una categoría para ver sus productos.' },
      { heading: 'Productos', items: [
        'Toca un encabezado para ordenar por ventas, ganancia, margen o cambio',
        'Clase A: los que hacen el 80% de tu venta, no pueden faltar. Clase B: el 15% siguiente. Clase C: el 5% final',
        'Se llevan juntos: productos que los clientes compran en la misma venta. Sirve para armar packs',
      ] },
      { heading: 'Días y horas', text: 'Cuánto se vende en promedio cada día y hora. Más intenso es más venta. Usa 30 o 90 días para que sea confiable.' },
      { heading: 'Inventario', text: 'Cuánta plata tienes en mercadería, qué reponer y qué no se está vendiendo.' },
      { heading: 'Cuánto queda', text: 'La ganancia de las ventas menos los gastos anotados en Tesorería. Es una estimación: depende de que anotes arriendo, sueldos y cuentas.' },
      { heading: 'Ganancia sin IVA', text: 'Lo vendido menos el costo que tenía cada producto al venderse, sin IVA. No descuenta arriendo, sueldos ni otros gastos. Lo que no tiene costo cuenta completo como ganancia, y se avisa.' },
      { heading: 'Reposición sugerida', text: 'Qué pedir según la velocidad de venta y lo que ya viene en camino.' },
      { heading: 'Sin movimiento', text: 'Productos con stock que no se vendieron en el período, partiendo por donde hay más plata detenida.' },
      { heading: 'Exportar a Excel', text: 'Descarga el detalle de ventas en un archivo que se abre con Excel. Útil para enviarlo a contabilidad.' },
    ],
  },
  '/marketing': {
    title: 'Marketing — Ideas para redes sociales',
    sections: [
      { heading: 'Paso a paso', items: [
        '1. La primera vez, completa "Datos del negocio": la IA solo ofrece lo que esté escrito ahí',
        '2. Elige una campaña o deja "Según la fecha". Escribe la promoción vigente, si la hay, y presiona "Generar ideas"',
        '3. Revisa cada idea: puedes editarla, aprobarla o descartarla',
        '4. En "Aprobadas", presiona "Crear imagen" y descárgala o compártela',
        '5. Presiona "Copiar texto" y pégalo en Instagram o Facebook junto a la imagen',
        '6. Vuelve y presiona "Ya la publiqué"',
        '7. Unos días después, en "Publicadas", marca si trajo mensajes o ventas: la IA aprende de eso',
      ] },
      { heading: 'Campañas e ideas', text: 'Las campañas cambian solas según la época del año y eligen los productos que calzan. En "Ideas para librerías y tiendas de juegos" hay publicaciones listas para adaptar, sobre todo videos.' },
      { heading: 'La imagen', text: 'Elige entre cuatro diseños: Impacto (oscuro y llamativo), Oferta (el descuento gigante), Vitrina (producto sobre un podio) y Tono (todo en un color). La etiqueta muestra el precio más bajo, o lo que escribas, como "10% dcto". Puedes cambiar los textos, el color y el tamaño, o agregar una foto tuya: la foto no se guarda en el sistema.' },
      { heading: 'Fotos con IA', text: 'Elige el diseño y el color, describe los objetos y presiona "Crear foto con IA". Cada una se cobra aparte y se pierde al recargar la página, así que descarga la imagen cuando te guste. Para mostrar un producto exacto, usa una foto real.' },
      { heading: 'Carruseles, historias y reels', text: 'Los carruseles y las historias traen varias láminas: revísalas una por una y se descargan todas juntas, numeradas. Los reels traen un guion para grabar con el teléfono, y la imagen sirve de portada.' },
      { heading: '¿Se publica solo?', text: 'No. La app propone y tú publicas.' },
      { heading: 'Precios y stock', text: 'Los precios se toman del inventario al copiar, no los escribe la IA. Si un producto se está agotando, aparece un aviso.' },
      { heading: 'Descuentos', text: 'La IA solo los anuncia si los escribes como promoción vigente. También te sugiere promociones, que no se publican: antes de usar una, revisa tu margen.' },
    ],
  },
  '/importar-sii': {
    title: 'Importar SII — Facturas de proveedores',
    sections: [
      { heading: 'Paso a paso', items: [
        '1. Elige el mes y presiona "Consultar". "Actualizar desde SII" trae lo nuevo',
        '2. Sube los XML de las facturas, varios a la vez: cada uno se une solo a la suya',
        '3. Presiona "Importar y recibir"',
        '4. Revisa a qué producto se suma cada línea y confirma',
      ] },
      { heading: '¿Para qué el XML?', text: 'El SII solo entrega el monto total. El detalle de productos viene en el XML que envía el proveedor. Sin él se puede registrar solo el monto.' },
      { heading: 'Notas de crédito', text: 'Se registran como descuento: bajan el total comprado y no mueven stock.' },
    ],
  },
  '/usuarios': {
    title: 'Usuarios — Quién puede ver qué',
    sections: [
      { heading: 'Los roles', items: [
        'Administrador — ve y hace todo',
        'Operador — vende, ve el inventario, hace inventariado y maneja la caja',
      ] },
      { heading: 'Al cambiar un rol', text: 'La persona debe cerrar sesión y volver a entrar. Nadie puede cambiar su propio rol.' },
    ],
  },
}
