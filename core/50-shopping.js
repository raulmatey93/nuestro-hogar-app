// Lógica de compra: sugerencias, habituales, estimación, precios y planes de mutación.
// Sin APIs de plataforma; las fechas llegan como 'YYYY-MM-DD'.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.shopping = (function () {
  var U = NH.util;

  function vivos(rows) {
    return (rows || []).filter(function (r) { return r && !r.borrado; });
  }

  function isNum(x) { return typeof x === 'number' && !isNaN(x); }

  function cents(x) { return Math.round(x * 100) / 100; }

  function fechasPorProducto(compras) {
    var por = {};
    vivos(compras).forEach(function (c) {
      if (!c.productoId || !c.fecha) return;
      var set = por[c.productoId] || (por[c.productoId] = {});
      set[c.fecha] = true;
    });
    return por;
  }

  // Lo que no se compra desde hace más de 2 meses ya no es costumbre: ni se sugiere ni cuenta como habitual.
  var VENTANA_DIAS = 60;
  // El ritmo de compra sale de las últimas veces, no de todo el historial: las costumbres cambian.
  var INTERVALOS_RECIENTES = 5;

  function suggestions(productos, compras, lista, hoyIso, opts) {
    var ventana = opts && isNum(opts.diasMax) ? opts.diasMax : VENTANA_DIAS;
    var enLista = {};
    vivos(lista).forEach(function (l) { enLista[l.productoId] = true; });
    var fechas = fechasPorProducto(compras);
    var out = [];
    vivos(productos).forEach(function (p) {
      if (enLista[p.id] || !fechas[p.id]) return;
      var ds = Object.keys(fechas[p.id]).sort();
      if (ds.length < 3) return;
      var intervalos = [];
      for (var i = 1; i < ds.length; i++) intervalos.push(U.daysBetween(ds[i - 1], ds[i]));
      var mediana = U.median(intervalos.slice(-INTERVALOS_RECIENTES));
      if (!(mediana > 0)) return;
      var desde = U.daysBetween(ds[ds.length - 1], hoyIso);
      if (desde < 0 || desde > ventana) return;
      var ratio = desde / mediana;
      if (desde >= 0.85 * mediana) {
        out.push({ productoId: p.id, nombre: p.nombre, medianaDias: mediana, diasDesde: desde, ratio: ratio });
      }
    });
    out.sort(function (a, b) { return b.ratio - a.ratio || (a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0); });
    return out;
  }

  /** Con hoyIso solo cuentan las compras de los últimos VENTANA_DIAS; sin él, todo el historial. */
  function habituales(productos, compras, limite, hoyIso) {
    var max = limite === undefined || limite === null ? 40 : limite;
    var veces = {};
    vivos(compras).forEach(function (c) {
      if (!c.productoId) return;
      if (hoyIso && !(c.fecha && U.daysBetween(c.fecha, hoyIso) <= VENTANA_DIAS)) return;
      veces[c.productoId] = (veces[c.productoId] || 0) + 1;
    });
    var out = [];
    vivos(productos).forEach(function (p) {
      var v = veces[p.id] || 0;
      if (v > 0 || p.favorito) out.push({ producto: p, veces: v });
    });
    out.sort(function (a, b) {
      var fa = a.producto.favorito ? 1 : 0, fb = b.producto.favorito ? 1 : 0;
      if (fa !== fb) return fb - fa;
      if (a.veces !== b.veces) return b.veces - a.veces;
      return U.normalizeText(a.producto.nombre) < U.normalizeText(b.producto.nombre) ? -1 :
        U.normalizeText(a.producto.nombre) > U.normalizeText(b.producto.nombre) ? 1 : 0;
    });
    return out.slice(0, max);
  }

  function estimate(lista, productos) {
    var porId = {};
    vivos(productos).forEach(function (p) { porId[p.id] = p; });
    var total = 0, conPrecio = 0, sinPrecio = 0;
    vivos(lista).forEach(function (l) {
      var p = porId[l.productoId];
      var precio = p ? (isNum(p.ultimoPrecio) ? p.ultimoPrecio : (isNum(p.precioHabitual) ? p.precioHabitual : null)) : null;
      if (precio === null) { sinPrecio++; return; }
      total += precio * (isNum(l.cantidad) ? l.cantidad : 1);
      conPrecio++;
    });
    return { total: cents(total), conPrecio: conPrecio, sinPrecio: sinPrecio };
  }

  function unitPrice(productoId, compras) {
    var rows = vivos(compras).filter(function (c) { return c.productoId === productoId && isNum(c.precio); });
    rows.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; });
    if (!rows.length) return { habitual: null, ultimo: null };
    var ultimos = rows.slice(-5).map(function (c) { return c.precio; });
    return { habitual: U.median(ultimos), ultimo: rows[rows.length - 1].precio };
  }

  function findProduct(productos, consulta) {
    var q = U.normalizeText(consulta);
    if (!q) return [];
    var iguales = [], empieza = [], contiene = [];
    vivos(productos).forEach(function (p) {
      var n = U.normalizeText(p.nombre);
      if (n === q) iguales.push(p);
      else if (n.indexOf(q) === 0) empieza.push(p);
      else if (n.indexOf(q) !== -1) contiene.push(p);
    });
    return iguales.concat(empieza, contiene);
  }

  function planComprar(itemLista, producto, compras, opts) {
    var existe = vivos(compras).some(function (c) { return c.listaId === itemLista.id; });
    if (existe) return { mutaciones: [] };
    var precio = isNum(opts.precio) ? opts.precio : null;
    var mutaciones = [{
      id: opts.uuid(), table: 'Compras', op: 'upsert', rowId: 'compra-' + itemLista.id,
      fields: {
        productoId: itemLista.productoId, nombre: producto ? producto.nombre : '',
        cantidad: isNum(itemLista.cantidad) ? itemLista.cantidad : 1,
        unidad: itemLista.unidad || (producto && producto.unidad) || '',
        precio: precio, tienda: (producto && producto.tienda) || '',
        fecha: opts.fecha, sesionId: '', listaId: itemLista.id
      }
    }, {
      id: opts.uuid(), table: 'Lista', op: 'delete', rowId: itemLista.id, fields: {}
    }];
    if (precio !== null && producto) {
      mutaciones.push({
        id: opts.uuid(), table: 'Productos', op: 'upsert', rowId: producto.id, fields: { ultimoPrecio: precio }
      });
    }
    return { mutaciones: mutaciones };
  }

  function planCerrarCompra(compras, opts) {
    var pendientes = vivos(compras).filter(function (c) { return c.fecha === opts.fecha && !c.sesionId; });
    var hayTotal = isNum(opts.total) && opts.total > 0;
    if (!pendientes.length && !hayTotal) return { mutaciones: [] };
    var sesionId = opts.uuid();
    var mutaciones = pendientes.map(function (c) {
      return { id: opts.uuid(), table: 'Compras', op: 'upsert', rowId: c.id, fields: { sesionId: sesionId } };
    });
    if (hayTotal) {
      mutaciones.push({
        id: opts.uuid(), table: 'Movimientos', op: 'upsert', rowId: sesionId,
        fields: {
          fecha: opts.fecha, importe: -cents(opts.total), concepto: 'Compra en ' + (opts.tienda || 'tienda'),
          categoriaId: opts.categoriaId || '', personaId: opts.actorId || '', metodo: null,
          origen: 'compra', huella: '', facturaId: '', notas: ''
        }
      });
    }
    return { mutaciones: mutaciones };
  }

  /** Devolver a la lista una compra marcada por error (sin cerrar): se borra la compra y, si el producto no
   *  está ya en la lista, vuelve con su cantidad. Id nuevo: la fila vieja de la lista está borrada y un upsert no la revive. */
  function planDevolverALista(compra, lista, opts) {
    if (!compra || compra.borrado || compra.sesionId || !compra.productoId) return { mutaciones: [] };
    var mutaciones = [{ id: opts.uuid(), table: 'Compras', op: 'delete', rowId: compra.id, fields: {} }];
    var yaEsta = vivos(lista).some(function (l) { return l.productoId === compra.productoId; });
    if (!yaEsta) {
      mutaciones.push({
        id: opts.uuid(), table: 'Lista', op: 'upsert', rowId: opts.uuid(),
        fields: { productoId: compra.productoId, cantidad: isNum(compra.cantidad) ? compra.cantidad : 1, unidad: compra.unidad || '', urgente: false, nota: '' }
      });
    }
    return { mutaciones: mutaciones };
  }

  /** Eliminar una compra cerrada a mano: sus productos y el gasto que creó en Dinero (mismo id que la sesión).
   *  Las de un ticket importado ('ticket:…') no: el ticket es el comprobante y se gestiona aparte. */
  function planEliminarCompra(compras, sesionId, movimientos, opts) {
    if (!sesionId || /^ticket:/.test(sesionId)) return { mutaciones: [] };
    var mutaciones = vivos(compras).filter(function (c) { return c.sesionId === sesionId; }).map(function (c) {
      return { id: opts.uuid(), table: 'Compras', op: 'delete', rowId: c.id, fields: {} };
    });
    if (vivos(movimientos).some(function (m) { return m.id === sesionId; })) {
      mutaciones.push({ id: opts.uuid(), table: 'Movimientos', op: 'delete', rowId: sesionId, fields: {} });
    }
    return { mutaciones: mutaciones };
  }

  return {
    suggestions: suggestions, habituales: habituales, estimate: estimate, unitPrice: unitPrice,
    findProduct: findProduct, planComprar: planComprar, planCerrarCompra: planCerrarCompra,
    planDevolverALista: planDevolverALista, planEliminarCompra: planEliminarCompra
  };
})();
