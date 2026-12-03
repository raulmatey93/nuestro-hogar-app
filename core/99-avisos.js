// Avisos de «Necesita atención» en Hoy: junta los de cada módulo, quita los aplazados y deja los más graves.
// Se calculan, no se guardan. Cada módulo expone NH.<modulo>.avisos(datos, ctx) → [aviso]:
//   aviso: { clave (estable y única, p. ej. 'factura-vencida:<id>'), gravedad (3 urgente, 2 pronto, 1 informativo),
//            titulo, texto?, ruta (p. ej. '/dinero/facturas'), accion? ('Ver' por defecto), fecha? ('YYYY-MM-DD', para ordenar) }
//   datos: { Tabla: filas vivas (sin borrar) }; ctx: { hoy: 'YYYY-MM-DD' (Madrid), ahoraMs, ajustes: { id: valor } }
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.avisos = (function () {
  var MODULOS = ['tareas', 'casa', 'dinero', 'piscina', 'bebe', 'pedidos', 'documentos', 'agenda'];
  var MAX = 3;
  var HUMEDAD_ALTA = 70;
  var HORAS_LECTURA = 72;

  function esAviso(a) {
    return !!(a && typeof a.clave === 'string' && a.clave && typeof a.titulo === 'string' && a.titulo &&
      typeof a.ruta === 'string' && (a.gravedad === 1 || a.gravedad === 2 || a.gravedad === 3));
  }

  // Humedad interior ≥ 70 % en la última medición de las últimas 72 h.
  function humedad(datos, ctx) {
    var ultima = null;
    (datos.Lecturas || []).forEach(function (l) {
      if (!l || l.lugar !== 'interior' || typeof l.humedad !== 'number') return;
      var t = Date.parse(l.fecha);
      if (!isFinite(t)) return;
      if (!ultima || t > ultima.t) ultima = { t: t, hr: l.humedad, id: l.id };
    });
    if (!ultima || ctx.ahoraMs - ultima.t > HORAS_LECTURA * 3600000 || ultima.hr < HUMEDAD_ALTA) return [];
    return [{
      clave: 'humedad-alta:' + ultima.id, gravedad: 2, titulo: 'Humedad alta en casa: ' + Math.round(ultima.hr) + ' %',
      texto: 'Ventila en la mejor franja o pon el deshumidificador.', ruta: '/casa', accion: 'Ver'
    }];
  }

  // clave → fecha hasta la que no vuelve (la más lejana si hay varias filas).
  function aplazados(datos, hoy) {
    var m = {};
    (datos.Aplazados || []).forEach(function (a) {
      if (!a || typeof a.clave !== 'string' || typeof a.hasta !== 'string') return;
      if (a.hasta > hoy && (!m[a.clave] || a.hasta > m[a.clave])) m[a.clave] = a.hasta;
    });
    return m;
  }

  function calcular(datos, ctx) {
    datos = datos || {};
    var todos = [];
    MODULOS.forEach(function (nombre) {
      var mod = NH[nombre];
      if (!mod || typeof mod.avisos !== 'function') return;
      var lista;
      try { lista = mod.avisos(datos, ctx) || []; } catch (e) {
        if (typeof console !== 'undefined') console.error('avisos de ' + nombre + ':', e && e.message);
        return;
      }
      lista.forEach(function (a) { if (esAviso(a)) todos.push(a); });
    });
    humedad(datos, ctx).forEach(function (a) { todos.push(a); });

    var fuera = aplazados(datos, ctx.hoy);
    var vistos = {}, vivos = [];
    todos.forEach(function (a) {
      if (fuera[a.clave] || vistos[a.clave]) return;
      vistos[a.clave] = true;
      vivos.push(a);
    });
    vivos.sort(function (a, b) {
      return (b.gravedad - a.gravedad) ||
        String(a.fecha || '9999').localeCompare(String(b.fecha || '9999')) ||
        a.titulo.localeCompare(b.titulo);
    });
    return { avisos: vivos.slice(0, MAX), total: vivos.length };
  }

  /** Fecha 'YYYY-MM-DD' sumando días (para «aplazar»). */
  function sumarDias(iso, n) {
    var d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  return { calcular: calcular, sumarDias: sumarDias, MODULOS: MODULOS, MAX: MAX };
})();
