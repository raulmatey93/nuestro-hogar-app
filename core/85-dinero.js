// F5 · Dinero: resumen del mes, últimos 12 meses, próximos cargos, estado de facturas, prorrateo, anomalías y avisos.
// Funciones puras: reciben `hoy` ('YYYY-MM-DD'), nunca leen el reloj. Importes: gasto negativo, ingreso positivo.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.dinero = (function () {
  var DIAS_AVISO_NO_DOMICILIADA = 3;   // las no domiciliadas avisan a los 3 días del cargo previsto
  var UMBRAL_ANOMALIA = 0.25;          // +25 % sobre la media de los últimos periodos
  var PERIODOS_ANOMALIA = 6;           // cuántos periodos anteriores entran en la media
  var MIN_PERIODOS_ANOMALIA = 2;
  var CARGO_AUSENTE = 'cargo-ausente'; // marca en Facturas.estado: un CSV que cubría el cargo no lo traía
  var MESES_DE_PERIODO = { mensual: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };

  function esNum(x) { return typeof x === 'number' && isFinite(x); }
  function r2(x) { return Math.round(x * 100) / 100; }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function vivos(lista) { return (lista || []).filter(function (f) { return f && !f.borrado; }); }
  function esFecha(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) && isFinite(Date.parse(s.slice(0, 10) + 'T00:00:00Z'));
  }
  function aDia(iso) { return Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z') / 86400000; }
  function deDia(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }
  function sumarDias(iso, n) { return deDia(aDia(iso) + n); }
  function mesDe(iso) { return String(iso).slice(0, 7); }
  function sumarMes(mes, n) {
    var a = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7)) - 1 + n;
    a += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    return a + '-' + (m < 9 ? '0' : '') + (m + 1);
  }
  function diasDelMes(mes) { return new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate(); }

  function listaJson(v) {
    if (Array.isArray(v)) return v;
    if (typeof v === 'string' && v) { try { var x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch (e) { return []; } }
    return [];
  }

  // ---------- Resumen del mes ----------

  function tipoDeCategoria(cat) { return cat && cat.tipo === 'fijo' ? 'fijo' : 'variable'; }

  /** Gasto, ingresos, presupuesto (suma de presupuestoMensual), reparto por categoría, fijo/variable y por persona. */
  function resumenMes(movimientos, categorias, mes) {
    var cats = vivos(categorias);
    var porId = {};
    cats.forEach(function (c) { porId[c.id] = c; });
    var gastado = {}, gasto = 0, ingresos = 0, fijo = 0, variable = 0, cuantos = 0, personas = {};

    vivos(movimientos).forEach(function (m) {
      if (!esNum(m.importe) || !esFecha(m.fecha) || mesDe(m.fecha) !== mes) return;
      cuantos++;
      if (m.importe > 0) { ingresos += m.importe; return; }
      var g = -m.importe;
      gasto += g;
      var clave = porId[m.categoriaId] ? m.categoriaId : '';
      gastado[clave] = (gastado[clave] || 0) + g;
      if (tipoDeCategoria(porId[m.categoriaId]) === 'fijo') fijo += g; else variable += g;
      var p = m.personaId || '';
      personas[p] = (personas[p] || 0) + g;
    });

    var presupuesto = null;
    var porCategoria = [];
    cats.forEach(function (c) {
      var pres = esNum(c.presupuestoMensual) && c.presupuestoMensual > 0 ? c.presupuestoMensual : null;
      if (pres !== null && c.tipo !== 'ingreso') presupuesto = (presupuesto || 0) + pres;
      var g = r2(gastado[c.id] || 0);
      if (g === 0 && pres === null) return;
      porCategoria.push({
        id: c.id, nombre: c.nombre || 'Sin nombre', tipo: c.tipo || 'variable', gastado: g, presupuesto: pres,
        restante: pres === null ? null : r2(pres - g), porcentaje: pres === null ? null : r3(g / pres), excedido: pres !== null && g > pres
      });
    });
    if (gastado[''] > 0) {
      porCategoria.push({ id: '', nombre: 'Sin categoría', tipo: 'variable', gastado: r2(gastado['']), presupuesto: null,
        restante: null, porcentaje: null, excedido: false });
    }
    porCategoria.sort(function (a, b) { return (b.gastado - a.gastado) || String(a.nombre).localeCompare(String(b.nombre)); });

    return {
      mes: mes, movimientos: cuantos, gasto: r2(gasto), ingresos: r2(ingresos), balance: r2(ingresos - gasto),
      presupuesto: presupuesto === null ? null : r2(presupuesto),
      restante: presupuesto === null ? null : r2(presupuesto - gasto),
      porcentaje: presupuesto === null ? null : r3(gasto / presupuesto),
      fijo: r2(fijo), variable: r2(variable), porCategoria: porCategoria,
      porPersona: Object.keys(personas).map(function (k) { return { personaId: k, gasto: r2(personas[k]) }; })
        .sort(function (a, b) { return b.gasto - a.gasto; })
    };
  }

  /** Gasto e ingresos de cada uno de los últimos 12 meses (el último es el de `hoy`), con ceros donde no hay nada. */
  function ultimos12(movimientos, hoy) {
    var fin = mesDe(hoy), meses = [], idx = {};
    for (var i = 11; i >= 0; i--) { var mes = sumarMes(fin, -i); idx[mes] = meses.length; meses.push({ mes: mes, gasto: 0, ingresos: 0 }); }
    vivos(movimientos).forEach(function (m) {
      if (!esNum(m.importe) || !esFecha(m.fecha)) return;
      var k = idx[mesDe(m.fecha)];
      if (k === undefined) return;
      if (m.importe < 0) meses[k].gasto += -m.importe; else meses[k].ingresos += m.importe;
    });
    meses.forEach(function (m) { m.gasto = r2(m.gasto); m.ingresos = r2(m.ingresos); });
    return meses;
  }

  // ---------- Facturas ----------

  function fechaReferencia(f) { return f.periodoHasta || f.emision || f.cargoPrevisto || f.fechaPago || ''; }

  /** ¿Tiene pago? Fecha de pago, o un movimiento vivo emparejado (por facturaId o por movimientoId). */
  function estaPagada(factura, movimientos) {
    if (factura.fechaPago) return true;
    var lista = vivos(movimientos);
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].facturaId === factura.id || (factura.movimientoId && lista[i].id === factura.movimientoId)) return true;
    }
    return false;
  }

  /**
   * pagada | vencida | cargada_sin_confirmar | prevista | pendiente.
   * Que llegue por correo nunca la marca pagada. Una domiciliada pasada la fecha de cargo queda
   * «cargada_sin_confirmar» (no avisa) salvo que un CSV que cubría la fecha no trajera el cargo.
   */
  function estadoFactura(factura, servicio, movimientos, hoy) {
    if (estaPagada(factura, movimientos)) return 'pagada';
    if (!esFecha(factura.cargoPrevisto)) return 'pendiente';
    if (factura.cargoPrevisto >= hoy) return 'prevista';
    if (servicio && servicio.domiciliada) return factura.estado === CARGO_AUSENTE ? 'vencida' : 'cargada_sin_confirmar';
    return 'vencida';
  }

  /** Reparte importe y consumo de cada factura por los días de su periodo y los suma por mes. */
  function prorrateoMensual(facturas) {
    var meses = {};
    function cubo(mes) {
      if (!meses[mes]) meses[mes] = { mes: mes, importe: 0, consumo: 0, hayImporte: false, hayConsumo: false, dias: 0, facturas: 0, sinPeriodo: false };
      return meses[mes];
    }
    vivos(facturas).forEach(function (f) {
      var imp = esNum(f.importe) ? f.importe : null, con = esNum(f.consumo) ? f.consumo : null;
      if (imp === null && con === null) return;
      var valido = esFecha(f.periodoDesde) && esFecha(f.periodoHasta) && f.periodoDesde <= f.periodoHasta;
      if (!valido) {
        var ref = [f.emision, f.cargoPrevisto, f.fechaPago].filter(esFecha)[0];
        if (!ref) return;
        var c = cubo(mesDe(ref));
        if (imp !== null) { c.importe += imp; c.hayImporte = true; }
        if (con !== null) { c.consumo += con; c.hayConsumo = true; }
        c.facturas++; c.sinPeriodo = true;
        return;
      }
      var d0 = aDia(f.periodoDesde), d1 = aDia(f.periodoHasta), total = d1 - d0 + 1;
      for (var mes = mesDe(f.periodoDesde); mes <= mesDe(f.periodoHasta); mes = sumarMes(mes, 1)) {
        var ini = Math.max(d0, aDia(mes + '-01')), fin = Math.min(d1, aDia(mes + '-' + diasDelMes(mes)));
        var dias = fin - ini + 1;
        if (dias <= 0) continue;
        var b = cubo(mes);
        if (imp !== null) { b.importe += imp * dias / total; b.hayImporte = true; }
        if (con !== null) { b.consumo += con * dias / total; b.hayConsumo = true; }
        b.dias += dias; b.facturas++;
      }
    });
    return Object.keys(meses).sort().map(function (k) {
      var b = meses[k];
      return {
        mes: b.mes, importe: b.hayImporte ? r2(b.importe) : null, consumo: b.hayConsumo ? r3(b.consumo) : null,
        dias: b.dias, diasMes: diasDelMes(b.mes), facturas: b.facturas,
        completo: b.sinPeriodo || b.dias >= diasDelMes(b.mes)
      };
    });
  }

  /**
   * Factura que se sale de lo habitual, o null. `historico` son las demás facturas del servicio.
   * Luz y agua: importe (por día si todos los periodos se conocen) más de un 25 % sobre la media de los últimos periodos.
   * Suscripción: el importe cambia respecto al de la factura anterior.
   */
  function anomalia(factura, historico, servicio) {
    if (!factura || !esNum(factura.importe)) return null;
    var tipo = servicio && servicio.tipo;
    var ref = fechaReferencia(factura);
    var previas = vivos(historico).filter(function (h) {
      return h.id !== factura.id && esNum(h.importe) && (!ref || !fechaReferencia(h) || fechaReferencia(h) < ref ||
        (fechaReferencia(h) === ref && String(h.id) < String(factura.id)));
    }).sort(function (a, b) { return String(fechaReferencia(b)).localeCompare(String(fechaReferencia(a))); });

    if (tipo === 'suscripcion') {
      if (!previas.length) return null;
      var antes = previas[0].importe;
      if (Math.abs(factura.importe - antes) < 0.005) return null;
      return { tipo: 'cambio-precio', referencia: r2(antes), variacion: antes ? r3((factura.importe - antes) / antes) : null };
    }
    if (tipo !== 'luz' && tipo !== 'agua') return null;
    var ultimas = previas.slice(0, PERIODOS_ANOMALIA);
    if (ultimas.length < MIN_PERIODOS_ANOMALIA) return null;
    function dias(f) {
      return esFecha(f.periodoDesde) && esFecha(f.periodoHasta) && f.periodoDesde <= f.periodoHasta ? aDia(f.periodoHasta) - aDia(f.periodoDesde) + 1 : 0;
    }
    var porDia = dias(factura) > 0 && ultimas.every(function (h) { return dias(h) > 0; });
    function valor(f) { return porDia ? f.importe / dias(f) : f.importe; }
    var media = ultimas.reduce(function (s, h) { return s + valor(h); }, 0) / ultimas.length;
    if (!(media > 0)) return null;
    var variacion = valor(factura) / media - 1;
    if (variacion <= UMBRAL_ANOMALIA) return null;
    return { tipo: 'subida', variacion: r3(variacion), referencia: r2(media * (porDia ? dias(factura) : 1)), periodos: ultimas.length };
  }

  // ---------- Próximos 30 días ----------

  /** Cargos previstos entre hoy y hoy+30: facturas sin pagar con cargo en ese rango y, por servicio activo, el cargo estimado que aún no tiene factura. */
  function proximos30(servicios, facturas, hoy) {
    var fin = sumarDias(hoy, 30), salida = [];
    var sv = vivos(servicios), porServicio = {};
    sv.forEach(function (s) { porServicio[s.id] = s; });
    var fs = vivos(facturas);

    fs.forEach(function (f) {
      if (f.fechaPago || f.movimientoId || !esFecha(f.cargoPrevisto) || f.cargoPrevisto < hoy || f.cargoPrevisto > fin) return;
      var s = porServicio[f.servicioId];
      salida.push({
        fecha: f.cargoPrevisto, servicioId: f.servicioId || '', nombre: s ? s.nombre : 'Factura',
        importe: esNum(f.importe) ? f.importe : (s && esNum(s.importeEstimado) ? s.importeEstimado : null),
        facturaId: f.id, estimado: !esNum(f.importe), domiciliada: !!(s && s.domiciliada)
      });
    });

    sv.forEach(function (s) {
      var cada = MESES_DE_PERIODO[s.periodicidad];
      if (s.activo === false || !cada) return;
      var anclaMes = esFecha(s.renovacion) ? Number(s.renovacion.slice(5, 7)) - 1 : null;
      var dia = esNum(s.diaCargo) && s.diaCargo >= 1 ? Math.floor(s.diaCargo) : (esFecha(s.renovacion) ? Number(s.renovacion.slice(8, 10)) : null);
      if (!dia || (cada > 1 && anclaMes === null)) return;
      for (var mes = mesDe(hoy); mes <= mesDe(fin); mes = sumarMes(mes, 1)) {
        if (cada > 1 && (((Number(mes.slice(5, 7)) - 1 - anclaMes) % cada) + cada) % cada !== 0) continue;
        var d = Math.min(dia, diasDelMes(mes));
        var fecha = mes + '-' + (d < 10 ? '0' : '') + d;
        if (fecha < hoy || fecha > fin) continue;
        var cubierto = fs.some(function (f) {
          return f.servicioId === s.id && esFecha(f.cargoPrevisto) && Math.abs(aDia(f.cargoPrevisto) - aDia(fecha)) <= 15;
        });
        if (cubierto) continue;
        salida.push({
          fecha: fecha, servicioId: s.id, nombre: s.nombre || 'Servicio', importe: esNum(s.importeEstimado) ? s.importeEstimado : null,
          facturaId: '', estimado: true, domiciliada: !!s.domiciliada
        });
      }
    });
    return salida.sort(function (a, b) { return a.fecha.localeCompare(b.fecha) || String(a.nombre).localeCompare(String(b.nombre)); });
  }

  // ---------- Avisos (contrato de 99-avisos.js) ----------

  /** Facturas vencidas sin pago: las domiciliadas solo si un CSV no trajo el cargo; las demás, a los 3 días del cargo. */
  function avisos(datos, ctx) {
    var servicios = {};
    vivos(datos.Servicios).forEach(function (s) { servicios[s.id] = s; });
    var movimientos = vivos(datos.Movimientos);
    var lista = [];
    vivos(datos.Facturas).forEach(function (f) {
      var s = servicios[f.servicioId];
      if (estadoFactura(f, s, movimientos, ctx.hoy) !== 'vencida') return;
      var ausente = !!(s && s.domiciliada);
      if (!ausente && ctx.hoy < sumarDias(f.cargoPrevisto, DIAS_AVISO_NO_DOMICILIADA)) return;
      var nombre = s && s.nombre ? s.nombre : 'Factura';
      lista.push({
        clave: 'factura-vencida:' + f.id, gravedad: 3,
        titulo: 'Factura sin pagar: ' + nombre,
        texto: ausente ? 'El banco no muestra el cargo previsto del ' + NH.util.fechaTexto(f.cargoPrevisto) + '.' : 'El cargo previsto era el ' + NH.util.fechaTexto(f.cargoPrevisto) + '.',
        ruta: '/dinero/facturas', accion: 'Ver', fecha: f.cargoPrevisto
      });
    });
    return lista;
  }

  return {
    CARGO_AUSENTE: CARGO_AUSENTE, MESES_DE_PERIODO: MESES_DE_PERIODO,
    resumenMes: resumenMes, ultimos12: ultimos12, proximos30: proximos30, estadoFactura: estadoFactura,
    estaPagada: estaPagada, prorrateoMensual: prorrateoMensual, anomalia: anomalia, avisos: avisos,
    mesDe: mesDe, sumarMes: sumarMes, sumarDias: sumarDias, listaJson: listaJson
  };
})();
