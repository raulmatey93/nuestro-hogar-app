// F7b · Paquetes y pedidos: estados, «ya está en camino» y avisos de devolución. Puro: `hoy` llega por parámetro.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.pedidos = (function () {
  // Estados que ofrece la app. Un pedido está «abierto» salvo que esté entregado, devuelto o cancelado.
  var ESTADOS = ['pedido', 'enviado', 'en camino', 'entregado', 'devuelto', 'cancelado'];
  var CERRADOS = { entregado: true, devuelto: true, cancelado: true };
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

  function estado(p) { return NH.util.normalizeText(p && p.estado); }
  function abierto(p) { return !!p && !p.borrado && !CERRADOS[estado(p)]; }

  // La tienda no siempre avisa de la entrega: un pedido abierto cuya llegada estimada pasó hace más de
  // DIAS_ATRASO días casi seguro que ya llegó, y deja de contar como «en camino» (sin tocar el dato).
  var DIAS_ATRASO = 3;
  function atrasado(p, hoy) {
    var f = String((p && p.llegadaEstimada) || '').slice(0, 10);
    return abierto(p) && !!hoy && /^\d{4}-\d{2}-\d{2}$/.test(f) && NH.util.daysBetween(f, hoy) > DIAS_ATRASO;
  }
  /** Abierto y no atrasado: lo que de verdad está por llegar. Sin `hoy`, igual que abierto. */
  function porLlegar(p, hoy) { return abierto(p) && !atrasado(p, hoy); }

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

  /** «Ya está en camino»: pedidos por llegar con un artículo que coincide con el producto. [{ id, tienda, estado, llegadaEstimada, articulo, cantidad }] */
  function enCamino(pedidos, nombreProducto, hoy) {
    var out = [];
    (pedidos || []).forEach(function (p) {
      if (!porLlegar(p, hoy)) return;
      var hallado = articulos(p).filter(function (x) { return coincide(nombreProducto, x.nombre); })[0];
      if (!hallado) return;
      out.push({ id: p.id, tienda: p.tienda || '', estado: p.estado || '', llegadaEstimada: p.llegadaEstimada || null,
        articulo: hallado.nombre, cantidad: hallado.cantidad });
    });
    out.sort(function (a, b) { return String(a.llegadaEstimada || '9999').localeCompare(String(b.llegadaEstimada || '9999')); });
    return out;
  }

  /** Reparto para la pantalla: { enCamino, entregados, devoluciones }. Los atrasados cuentan como entregados.
   *  Devoluciones: entregados o abiertos con plazo vigente, sin devolver. */
  function clasificar(pedidos, hoy) {
    var vivos = (pedidos || []).filter(function (p) { return p && !p.borrado; });
    var porLlegada = function (a, b) { return String(a.llegadaEstimada || '9999').localeCompare(String(b.llegadaEstimada || '9999')); };
    var enC = vivos.filter(function (p) { return porLlegar(p, hoy); }).sort(porLlegada);
    var ent = vivos.filter(function (p) { return estado(p) === 'entregado' || atrasado(p, hoy); })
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

  /** Nombre corto del pedido: «Amazon: Plancha de pelo y 1 más». */
  function titulo(p) {
    var a = articulos(p);
    return ((p && p.tienda) || 'Pedido') + (a.length ? ': ' + a[0].nombre + (a.length > 1 ? ' y ' + (a.length - 1) + ' más' : '') : '');
  }

  /** Lo que está por llegar, agrupado por el día de llegada estimada (para la agenda): { 'YYYY-MM-DD': [pedido, …] }. Sin fecha no entra. */
  function entregasPorDia(pedidos, hoy) {
    var out = {};
    (pedidos || []).forEach(function (p) {
      var f = String((p && p.llegadaEstimada) || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !porLlegar(p, hoy)) return;
      (out[f] = out[f] || []).push(p);
    });
    return out;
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

  function round2(x) { return Math.round(x * 100) / 100; }

  /** Día en que se hizo el pedido: fechaPedido o, si no la tiene, el día en que se apuntó. */
  function diaPedido(p) {
    var f = String((p && p.fechaPedido) || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(f)) return f;
    var c = String((p && p.creado) || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(c) ? c : '';
  }

  /**
   * Compras de un mes ('AAAA-MM'): { mes, pedidos, total, sinImporte, porLlegar, devuelto, cancelados, porTienda: [{ tienda, total, pedidos }] }.
   * El total no cuenta lo cancelado ni lo devuelto (lo devuelto se suma aparte). Pedidos del más reciente al más antiguo.
   */
  function gastoMes(pedidos, mes) {
    var del = (pedidos || []).filter(function (p) { return p && !p.borrado && diaPedido(p).slice(0, 7) === mes; })
      .sort(function (a, b) { return diaPedido(b).localeCompare(diaPedido(a)); });
    var r = { mes: mes, pedidos: del, total: 0, sinImporte: 0, porLlegar: 0, devuelto: 0, cancelados: 0, porTienda: [] };
    var tiendas = {};
    del.forEach(function (p) {
      var e = estado(p);
      var tieneImporte = typeof p.importe === 'number' && isFinite(p.importe);
      if (e === 'cancelado') { r.cancelados++; return; }
      if (abierto(p)) r.porLlegar++;
      if (e === 'devuelto') { if (tieneImporte) r.devuelto += p.importe; return; }
      if (!tieneImporte) { r.sinImporte++; return; }
      r.total += p.importe;
      var t = String(p.tienda || '').trim() || 'Sin tienda';
      var k = NH.util.normalizeText(t);
      if (!tiendas[k]) { tiendas[k] = { tienda: t, total: 0, pedidos: 0 }; r.porTienda.push(tiendas[k]); }
      else if (tiendas[k].tienda === tiendas[k].tienda.toLowerCase() && t !== t.toLowerCase()) tiendas[k].tienda = t;
      tiendas[k].total += p.importe;
      tiendas[k].pedidos++;
    });
    r.total = round2(r.total);
    r.devuelto = round2(r.devuelto);
    r.porTienda.forEach(function (x) { x.total = round2(x.total); });
    r.porTienda.sort(function (a, b) { return b.total - a.total; });
    return r;
  }

  return {
    ESTADOS: ESTADOS, DIAS_ATRASO: DIAS_ATRASO, abierto: abierto, atrasado: atrasado, porLlegar: porLlegar, articulos: articulos, enCamino: enCamino, clasificar: clasificar, llegadas: llegadas, avisos: avisos,
    titulo: titulo, entregasPorDia: entregasPorDia,
    diaPedido: diaPedido, gastoMes: gastoMes
  };
})();
