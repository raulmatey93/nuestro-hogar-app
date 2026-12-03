// F6 · Piscina: rangos, referencia de presión, próxima lectura, tendencias, dosis y avisos. Lógica pura.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.piscina = (function () {
  var FUENTE_RD =
    'Real Decreto 742/2013, anexo I (BOE-A-2013-10580, https://www.boe.es/eli/es/rd/2013/09/27/742). ' +
    'Es la norma de las piscinas de uso público; en una unifamiliar no es obligatoria y sirve de referencia.';

  // Ajustes por defecto (clave `piscina` de Ajustes). Los rangos de cloro libre y pH están verificados en el BOE;
  // la alcalinidad no figura en esa norma y no se ha verificado en otra fuente: queda vacía para rellenarla.
  function defecto() {
    return {
      volumen: 48.8,
      referenciaPresion: 0.78,
      rangos: {
        cloroLibre: { min: 0.5, max: 2.0, unidad: 'mg/L', fuente: FUENTE_RD },
        ph: { min: 7.2, max: 8.0, unidad: '', fuente: FUENTE_RD },
        alcalinidad: { min: null, max: null, unidad: 'mg/L', fuente: '' }
      },
      temporada: { desdeMes: 5, hastaMes: 10 },
      cloracion: 'liquido',
      umbrales: { presionAtento: 0.3, presionRevisar: 0.5 }
    };
  }

  var PARAMETROS = [
    { clave: 'cloroLibre', etiqueta: 'Cloro libre', tol: 0.2 },
    { clave: 'ph', etiqueta: 'pH', tol: 0.1 },
    { clave: 'alcalinidad', etiqueta: 'Alcalinidad', tol: 10 },
    { clave: 'presion', etiqueta: 'Presión', tol: 0.05 },
    { clave: 'tempAgua', etiqueta: 'Temperatura del agua', tol: 1 }
  ];

  function esNum(x) { return typeof x === 'number' && isFinite(x); }
  function aNum(x) {
    if (esNum(x)) return x;
    if (typeof x === 'string' && x.trim() !== '') { var n = Number(x.replace(',', '.')); return isFinite(n) ? n : null; }
    return null;
  }
  function r2(x) { return Math.round(x * 100) / 100; }
  function coma(x, d) { return (Math.round(x * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d).replace('.', ','); }

  function objeto(v) {
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { return null; } }
    return (v && typeof v === 'object') ? v : null;
  }

  // Mezcla lo guardado con los valores por defecto; lo inválido se ignora.
  function ajustesCon(valor) {
    var a = defecto();
    var v = objeto(valor);
    if (!v) return a;
    if (aNum(v.volumen) !== null && aNum(v.volumen) > 0) a.volumen = aNum(v.volumen);
    if (aNum(v.referenciaPresion) !== null && aNum(v.referenciaPresion) > 0) a.referenciaPresion = aNum(v.referenciaPresion);
    var r = objeto(v.rangos);
    if (r) {
      Object.keys(a.rangos).forEach(function (k) {
        var x = objeto(r[k]);
        if (!x) return;
        if ('min' in x) a.rangos[k].min = aNum(x.min);
        if ('max' in x) a.rangos[k].max = aNum(x.max);
        if (typeof x.fuente === 'string') a.rangos[k].fuente = x.fuente;
        if (typeof x.unidad === 'string') a.rangos[k].unidad = x.unidad;
      });
    }
    var t = objeto(v.temporada);
    if (t) {
      var d = aNum(t.desdeMes), h = aNum(t.hastaMes);
      if (d !== null && d >= 1 && d <= 12) a.temporada.desdeMes = Math.floor(d);
      if (h !== null && h >= 1 && h <= 12) a.temporada.hastaMes = Math.floor(h);
    }
    if (v.cloracion === 'liquido' || v.cloracion === 'pastillas' || v.cloracion === 'salina') a.cloracion = v.cloracion;
    var u = objeto(v.umbrales);
    if (u) {
      if (aNum(u.presionAtento) !== null && aNum(u.presionAtento) > 0) a.umbrales.presionAtento = aNum(u.presionAtento);
      if (aNum(u.presionRevisar) !== null && aNum(u.presionRevisar) > 0) a.umbrales.presionRevisar = aNum(u.presionRevisar);
    }
    return a;
  }

  // ---- Fechas ----
  function fechaLocal(iso) {
    if (typeof iso !== 'string' || iso === '') return null;
    if (iso.length <= 10) return iso;
    var ms = Date.parse(iso);
    if (!isFinite(ms)) return null;
    return NH.ventilacion.horaLocal(ms).slice(0, 10);
  }
  function diasEntre(a, b) {
    function ms(s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); }
    return Math.round((ms(b) - ms(a)) / 86400000);
  }
  function sumarDias(iso, n) {
    var d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 86400000);
    return d.toISOString().slice(0, 10);
  }
  function enTemporada(ajustes, hoy) {
    var a = ajustesCon(ajustes);
    var mes = +hoy.slice(5, 7);
    var d = a.temporada.desdeMes, h = a.temporada.hastaMes;
    return d <= h ? (mes >= d && mes <= h) : (mes >= d || mes <= h);
  }

  function vivas(filas) {
    return (Array.isArray(filas) ? filas : []).filter(function (f) { return f && f.borrado !== true; });
  }
  function porFecha(filas, desc) {
    var l = vivas(filas).map(function (f) { return { f: f, ms: Date.parse(f.fecha) }; })
      .filter(function (x) { return isFinite(x.ms); });
    l.sort(function (a, b) { return desc ? b.ms - a.ms : a.ms - b.ms; });
    return l.map(function (x) { return x.f; });
  }

  // La última operación con nuevaReferencia manda; si no hay, la de los ajustes.
  function referenciaVigente(ajustes, operaciones) {
    var a = ajustesCon(ajustes);
    var ops = porFecha(operaciones, true);
    for (var i = 0; i < ops.length; i++) {
      var v = aNum(ops[i].nuevaReferencia);
      if (v !== null && v > 0) {
        return { valor: v, origen: 'lavado', desde: fechaLocal(ops[i].fecha), texto: 'Nueva referencia tras lavado' };
      }
    }
    return { valor: a.referenciaPresion, origen: 'ajustes', desde: null, texto: 'Referencia de los ajustes' };
  }

  function ultimoValor(lecturas, campo) {
    var l = porFecha(lecturas, true);
    for (var i = 0; i < l.length; i++) {
      var v = aNum(l[i][campo]);
      if (v !== null) return { valor: v, fecha: l[i].fecha, id: l[i].id };
    }
    return null;
  }

  function nivelPresion(dif, u) {
    if (dif >= u.presionRevisar) return 'revisar';
    if (dif >= u.presionAtento) return 'atento';
    return 'normal';
  }

  function proximaLectura(ultimaFecha, temporada, hoy) {
    var min = temporada ? 2 : 7;
    var max = temporada ? 3 : 7;
    if (!ultimaFecha) return { toca: true, abierta: true, desde: null, hasta: null, intervalo: [min, max], diasRestantes: null };
    var dias = diasEntre(ultimaFecha, hoy);
    return {
      toca: dias >= max,
      abierta: dias >= min,
      desde: sumarDias(ultimaFecha, min),
      hasta: sumarDias(ultimaFecha, max),
      intervalo: [min, max],
      diasRestantes: max - dias
    };
  }

  function estado(lecturas, operaciones, ajustes, hoy) {
    var a = ajustesCon(ajustes);
    var orden = porFecha(lecturas, true);
    var ultima = orden.length ? orden[0] : null;
    var ultimaFecha = ultima ? fechaLocal(ultima.fecha) : null;
    var temporada = enTemporada(a, hoy);

    var parametros = PARAMETROS.map(function (p) {
      var uv = ultimoValor(lecturas, p.clave);
      var r = a.rangos[p.clave] || null;
      var tieneRango = !!(r && (r.min !== null || r.max !== null));
      var est;
      if (!uv) est = 'sinDato';
      else if (!r) est = 'ok';
      else if (!tieneRango) est = 'sinRango';
      else if (r.min !== null && uv.valor < r.min) est = 'bajo';
      else if (r.max !== null && uv.valor > r.max) est = 'alto';
      else est = 'ok';
      return {
        clave: p.clave, etiqueta: p.etiqueta, valor: uv ? uv.valor : null, fecha: uv ? uv.fecha : null,
        min: r ? r.min : null, max: r ? r.max : null, unidad: r ? r.unidad : '', fuente: r ? r.fuente : '',
        estado: est
      };
    });

    var ref = referenciaVigente(a, operaciones);
    var up = ultimoValor(lecturas, 'presion');
    var presion = null;
    if (up) {
      var dif = r2(up.valor - ref.valor);
      presion = { valor: up.valor, fecha: up.fecha, referencia: ref, diferencia: dif, nivel: nivelPresion(dif, a.umbrales) };
    }

    return {
      ultima: ultima,
      ultimaFecha: ultimaFecha,
      diasDesdeUltima: ultimaFecha ? diasEntre(ultimaFecha, hoy) : null,
      parametros: parametros,
      fuera: parametros.filter(function (p) { return p.estado === 'bajo' || p.estado === 'alto'; }),
      presion: presion,
      referencia: ref,
      enTemporada: temporada,
      modo: temporada ? 'temporada' : 'invierno',
      proxima: proximaLectura(ultimaFecha, temporada, hoy)
    };
  }

  // Solo con 3 lecturas o más con ese valor; mira las 5 últimas.
  function tendencia(lecturas, campo) {
    var vals = [];
    porFecha(lecturas, false).forEach(function (l) {
      var v = aNum(l[campo]);
      if (v !== null) vals.push(v);
    });
    if (vals.length < 3) return null;
    vals = vals.slice(-5);
    var n = vals.length, sx = 0, sy = 0, sxy = 0, sxx = 0, i;
    for (i = 0; i < n; i++) { sx += i; sy += vals[i]; sxy += i * vals[i]; sxx += i * i; }
    var pend = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    var cambio = pend * (n - 1);
    var tol = 0;
    PARAMETROS.forEach(function (p) { if (p.clave === campo) tol = p.tol; });
    var dir = Math.abs(cambio) < tol ? 'estable' : (cambio > 0 ? 'sube' : 'baja');
    return { direccion: dir, cambio: r2(cambio), n: n };
  }

  // Dosis de cloro líquido: mL = Δppm · V(m³) · 100 / C, con C en g de cloro disponible por 100 mL.
  // (1 ppm = 1 g/m³; C g/100 mL = 10·C mg/mL.) La fórmula Δppm·V/(C·10) del diseño da litros, no mL.
  function dosisCloro(deltaPpm, volumenM3, concentracion) {
    var d = aNum(deltaPpm), v = aNum(volumenM3), c = aNum(concentracion);
    if (d === null || v === null || c === null || d <= 0 || v <= 0 || c <= 0) return null;
    return Math.round(d * v * 100 / c);
  }

  // El pH no se calcula: solo se enseña la dosis del fabricante que se haya escrito en el producto.
  function dosisPh(producto) {
    var t = producto && typeof producto.notasDosis === 'string' ? producto.notasDosis.trim() : '';
    return t === '' ? null : t;
  }

  function avisos(datos, ctx) {
    datos = datos || {};
    var ajustes = ctx && ctx.ajustes ? ctx.ajustes.piscina : null;
    var a = ajustesCon(ajustes);
    var up = ultimoValor(datos.PiscinaLecturas, 'presion');
    if (!up) return [];
    var ref = referenciaVigente(a, datos.PiscinaOperaciones);
    var dif = r2(up.valor - ref.valor);
    if (dif < a.umbrales.presionRevisar) return [];
    return [{
      clave: 'piscina-presion:' + up.id,
      gravedad: 2,
      titulo: 'Presión del filtro alta: ' + coma(up.valor, 2) + ' bar',
      texto: coma(dif, 2) + ' bar por encima de la referencia (' + coma(ref.valor, 2) + '). Conviene revisar el filtro.',
      ruta: '/piscina',
      accion: 'Ver',
      fecha: fechaLocal(up.fecha) || undefined
    }];
  }

  return {
    defecto: defecto, ajustesCon: ajustesCon, PARAMETROS: PARAMETROS, FUENTE_RD: FUENTE_RD,
    referenciaVigente: referenciaVigente, estado: estado, tendencia: tendencia, enTemporada: enTemporada,
    dosisCloro: dosisCloro, dosisPh: dosisPh, avisos: avisos, fechaLocal: fechaLocal, diasEntre: diasEntre
  };
})();
