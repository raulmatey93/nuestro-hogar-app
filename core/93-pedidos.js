// F7b · Paquetes y pedidos: estados, «ya está en camino» y avisos de devolución. Puro: `hoy` llega por parámetro.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.pedidos = (function () {
  // Estados que ofrece la app. Un pedido está «abierto» salvo que esté entregado, devuelto o cancelado.
  var ESTADOS = ['pedido', 'enviado', 'en camino', 'entregado', 'devuelto', 'cancelado'];
  var CERRADOS = { entregado: true, devuelto: true, cancelado: true };
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

  function estado(p) { return NH.util.normalizeText(p && p.estado); }
  function abierto(p) { return !!p && !p.borrado && !CERRADOS[estado(p)]; }

  /** Artículos del pedido: [{ nombre, cantidad, imagen }]. Acepta JSON como objeto o como texto. */
  function articulos(p) {
    var a = p && p.articulos;
    if (typeof a === 'string') { try { a = JSON.parse(a); } catch (e) { a = null; } }
    if (!Array.isArray(a)) return [];
    return a.map(function (x) {
      if (typeof x === 'string') x = { nombre: x };
      if (!x || typeof x.nombre !== 'string' || !x.nombre.trim()) return null;
      var n = Number(x.cantidad);
      return { nombre: x.nombre.trim(), cantidad: isFinite(n) && n > 0 ? n : 1, imagen: typeof x.imagen === 'string' ? x.imagen : '' };
    }).filter(Boolean);
  }

  function palabras(s) {
    return NH.util.normalizeText(s).split(/[^a-z0-9ñ]+/).filter(function (w) { return w.length >= 3; })
      .map(function (w) { return w.length > 4 ? w.replace(/(es|s)$/, '') : w.replace(/s$/, ''); });
  }

  function coincide(producto, articulo) {
    var a = palabras(producto), b = palabras(articulo);
    if (!a.length || !b.length) return false;
    var contiene = function (xs, ys) { return xs.every(function (x) { return ys.indexOf(x) !== -1; }); };
    return contiene(a, b) || contiene(b, a);
  }

  /** «Ya está en camino»: pedidos abiertos con un artículo que coincide con el producto. [{ id, tienda, estado, llegadaEstimada, articulo, cantidad }] */
  function enCamino(pedidos, nombreProducto) {
    var out = [];
    (pedidos || []).forEach(function (p) {
      if (!abierto(p)) return;
      var hallado = articulos(p).filter(function (x) { return coincide(nombreProducto, x.nombre); })[0];
      if (!hallado) return;
      out.push({ id: p.id, tienda: p.tienda || '', estado: p.estado || '', llegadaEstimada: p.llegadaEstimada || null,
        articulo: hallado.nombre, cantidad: hallado.cantidad });
    });
    out.sort(function (a, b) { return String(a.llegadaEstimada || '9999').localeCompare(String(b.llegadaEstimada || '9999')); });
    return out;
  }

  /** Reparto para la pantalla: { enCamino, entregados, devoluciones } (devoluciones: entregados o abiertos con plazo vigente, sin devolver). */
  function clasificar(pedidos, hoy) {
    var vivos = (pedidos || []).filter(function (p) { return p && !p.borrado; });
    var porLlegada = function (a, b) { return String(a.llegadaEstimada || '9999').localeCompare(String(b.llegadaEstimada || '9999')); };
    var enC = vivos.filter(abierto).sort(porLlegada);
    var ent = vivos.filter(function (p) { return estado(p) === 'entregado'; })
      .sort(function (a, b) { return String(b.llegadaEstimada || b.fechaPedido || '').localeCompare(String(a.llegadaEstimada || a.fechaPedido || '')); });
    var dev = vivos.filter(function (p) {
      var e = estado(p);
      return p.devolucionHasta && p.devolucionHasta >= hoy && e !== 'devuelto' && e !== 'cancelado';
    }).sort(function (a, b) { return String(a.devolucionHasta).localeCompare(String(b.devolucionHasta)); });
    return { enCamino: enC, entregados: ent, devoluciones: dev };
  }

  /** Pedidos abiertos que llegan hoy o mañana: { hoy: [...], manana: [...] }. */
  function llegadas(pedidos, hoy) {
    var manana = NH.util.addDays(hoy, 1);
    var abiertos = (pedidos || []).filter(abierto);
    return {
      hoy: abiertos.filter(function (p) { return p.llegadaEstimada === hoy; }),
      manana: abiertos.filter(function (p) { return p.llegadaEstimada === manana; })
    };
  }

  function nombreDia(iso) { return DIAS[new Date(iso + 'T12:00:00Z').getUTCDay()]; }

  /** Avisos: devolución que vence en ≤ 3 días (gravedad 2; 3 si vence hoy). */
  function avisos(datos, ctx) {
    var out = [];
    (datos.Pedidos || []).forEach(function (p) {
      var e = estado(p);
      if (!p || !p.devolucionHasta || e === 'devuelto' || e === 'cancelado') return;
      var dias = NH.util.daysBetween(ctx.hoy, p.devolucionHasta);
      if (dias < 0 || dias > 3) return;
      var cuando = dias === 0 ? 'vence hoy' : dias === 1 ? 'vence mañana' : 'vence el ' + nombreDia(p.devolucionHasta);
      var que = p.tienda || (articulos(p)[0] || {}).nombre || 'un pedido';
      out.push({
        clave: 'devolucion-vence:' + p.id, gravedad: dias === 0 ? 3 : 2, titulo: 'La devolución de «' + que + '» ' + cuando,
        ruta: '/paquetes', accion: 'Ver', fecha: p.devolucionHasta
      });
    });
    return out;
  }

  return { ESTADOS: ESTADOS, abierto: abierto, articulos: articulos, enCamino: enCamino, clasificar: clasificar, llegadas: llegadas, avisos: avisos };
})();
