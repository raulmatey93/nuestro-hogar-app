// Ventilación inteligente: humedad absoluta, mejor ventana para abrir ventanas y
// aviso de deshumidificador. Lógica pura, sin APIs de plataforma.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.ventilacion = (function () {
  var UMBRALES = {
    lluviaMax: 40,
    vientoMax: 40,
    deltaMin: 1,
    deltaFuerte: 2,
    horasMedido: 6,
    horasCaduca: 72,
    hrConviene: 65,
    hrOpcional: 60,
    horasDeshum: 6,
    // Solo se proponen horas en las que se está despierto: de horaDesde a horaHasta (sin incluirla).
    horaDesde: 8,
    horaHasta: 22,
    // Sin medición de dentro se supone esta temperatura (en los meses de calor, la segunda).
    tDentro: 20,
    tDentroCalor: 25,
    // Sin medición, horas casi igual de secas (hasta esta diferencia, g/m³) se desempatan por temperatura.
    toleranciaAh: 0.5,
    mesesFrios: [11, 12, 1, 2, 3],
    mesesCalor: [6, 7, 8, 9]
  };

  function umbralesDe(u) {
    var r = {};
    var k;
    for (k in UMBRALES) if (Object.prototype.hasOwnProperty.call(UMBRALES, k)) r[k] = UMBRALES[k];
    if (u) for (k in u) if (Object.prototype.hasOwnProperty.call(u, k) && u[k] !== undefined && u[k] !== null) r[k] = u[k];
    return r;
  }

  function esNum(x) { return typeof x === 'number' && isFinite(x); }
  function r1(x) { return esNum(x) ? Math.round(x * 10) / 10 : null; }
  function r0(x) { return esNum(x) ? Math.round(x) : null; }
  function coma(x) { return String(r1(x)).replace('.', ','); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function psat(t) { return 6.112 * Math.exp(17.62 * t / (243.12 + t)); }

  function ahRaw(t, hr) {
    if (!esNum(t) || !esNum(hr)) return null;
    return 216.7 * (hr / 100 * psat(t)) / (273.15 + t);
  }

  function humedadAbsoluta(t, hr) { return r1(ahRaw(t, hr)); }

  function puntoRocioRaw(t, hr) {
    if (!esNum(t) || !esNum(hr) || hr <= 0) return null;
    var g = Math.log(hr / 100) + 17.62 * t / (243.12 + t);
    return 243.12 * g / (17.62 - g);
  }
  function puntoRocio(t, hr) { return r1(puntoRocioRaw(t, hr)); }

  function hrDeAh(ah, t) {
    if (!esNum(ah) || !esNum(t)) return null;
    var hr = ah * (273.15 + t) / (216.7 * psat(t)) * 100;
    return Math.max(0, Math.min(100, hr));
  }
  function hrAlCalentar(tOut, hrOut, tIn) {
    var h = hrDeAh(ahRaw(tOut, hrOut), tIn);
    return h === null ? null : r0(h);
  }

  // ---- Interior ----
  function parseMs(iso) {
    if (iso === null || iso === undefined || iso === '') return null;
    var ms = (typeof iso === 'number') ? iso : Date.parse(iso);
    return isFinite(ms) ? ms : null;
  }

  // Última lectura interior válida (y su edad), sin aplicar caducidad.
  function ultimaLecturaInterior(lecturas, ahoraMs) {
    if (!Array.isArray(lecturas) || !esNum(ahoraMs)) return null;
    var best = null;
    var bestMs = -Infinity;
    for (var i = 0; i < lecturas.length; i++) {
      var l = lecturas[i];
      if (!l || l.borrado === true || l.lugar !== 'interior') continue;
      if (!esNum(l.temperatura) || !esNum(l.humedad)) continue;
      var ms = parseMs(l.fecha);
      if (ms === null) continue;
      if (ms > bestMs) { bestMs = ms; best = l; }
    }
    if (!best) return null;
    var edad = Math.max(0, (ahoraMs - bestMs) / 3600000);
    return { lectura: best, edadHoras: edad };
  }

  function ultimaInterior(lecturas, ahoraMs, umbrales) {
    var u = umbralesDe(umbrales);
    var x = ultimaLecturaInterior(lecturas, ahoraMs);
    if (!x || x.edadHoras > u.horasCaduca) return null;
    var l = x.lectura;
    return {
      temp: l.temperatura,
      hr: l.humedad,
      ah: r1(ahRaw(l.temperatura, l.humedad)),
      rocio: r1(puntoRocioRaw(l.temperatura, l.humedad)),
      fecha: l.fecha,
      edadHoras: r1(x.edadHoras),
      confianza: x.edadHoras <= u.horasMedido ? 'medido' : 'reciente'
    };
  }

  // ---- Hora local de Madrid ----
  function ultimoDomingoUtc(anio, mes0) {
    // 01:00 UTC del último domingo del mes (mes0: 0-11)
    var d = new Date(Date.UTC(anio, mes0 + 1, 0, 1, 0, 0));
    d.setUTCDate(d.getUTCDate() - d.getUTCDay());
    return d.getTime();
  }
  function offsetMadridHoras(ms) {
    var y = new Date(ms).getUTCFullYear();
    return (ms >= ultimoDomingoUtc(y, 2) && ms < ultimoDomingoUtc(y, 9)) ? 2 : 1;
  }
  function horaLocal(ms) {
    var d = new Date(ms + offsetMadridHoras(ms) * 3600000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) +
      'T' + pad(d.getUTCHours()) + ':00';
  }

  // ---- Ventana ----
  function enLista(lista, m) {
    if (!Array.isArray(lista) || !esNum(m)) return false;
    return lista.indexOf(m) !== -1;
  }

  function siguienteHora(h) {
    // 'YYYY-MM-DDTHH:00' + 1 h, tratada como reloj local naïf
    var ms = Date.UTC(+h.slice(0, 4), +h.slice(5, 7) - 1, +h.slice(8, 10), +h.slice(11, 13)) + 3600000;
    var d = new Date(ms);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) +
      'T' + pad(d.getUTCHours()) + ':00';
  }

  function duracion(difMedia) {
    if (difMedia > 15) return { min: 5, max: 5, texto: '5 min con corriente cruzada' };
    if (difMedia >= 10) return { min: 5, max: 10, texto: '5–10 min' };
    if (difMedia >= 5) return { min: 10, max: 15, texto: '10–15 min' };
    return { min: 15, max: 30, texto: '15–30 min' };
  }

  function media(arr, f) {
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += f(arr[i]);
    return s / arr.length;
  }

  // Prepara las próximas 24 h con AH y aptitud.
  function prepararHoras(horas, ahoraHora, u) {
    var lista = [];
    if (Array.isArray(horas)) {
      for (var i = 0; i < horas.length; i++) {
        var h = horas[i];
        if (!h || typeof h.hora !== 'string') continue;
        if (ahoraHora && h.hora < ahoraHora) continue;
        lista.push(h);
      }
    }
    lista.sort(function (a, b) { return a.hora < b.hora ? -1 : (a.hora > b.hora ? 1 : 0); });
    lista = lista.slice(0, 24);
    return lista.map(function (h) {
      var ah = ahRaw(h.temp, h.hr);
      var razon = null;
      var hl = +h.hora.slice(11, 13);
      if (!(hl >= u.horaDesde && hl < u.horaHasta)) razon = 'noche';
      else if (esNum(h.lluviaProb) && h.lluviaProb >= u.lluviaMax) razon = 'lluvia';
      else if (esNum(h.viento) && h.viento >= u.vientoMax) razon = 'viento';
      else if (ah === null) razon = 'sin datos';
      return {
        h: h, ah: ah, apta: razon === null, razon: razon,
        sinDato: !esNum(h.lluviaProb) || !esNum(h.viento)
      };
    });
  }

  function recomendar(entrada) {
    var e = entrada || {};
    var u = umbralesDe(e.umbrales);
    var ahoraMs = esNum(e.ahoraMs) ? e.ahoraMs : null;
    var ahoraHora = e.ahoraHora || (ahoraMs !== null ? horaLocal(ahoraMs) : null);
    var interior = ahoraMs !== null ? ultimaInterior(e.lecturas, ahoraMs, u) : null;
    var lectura = ahoraMs !== null ? ultimaLecturaInterior(e.lecturas, ahoraMs) : null;
    var modo = interior ? 'interior' : 'exterior';
    var notas = [];

    if (lectura && !interior) {
      notas.push('La última medición de dentro tiene más de ' + u.horasCaduca + ' h y no se usa.');
    } else if (interior && interior.confianza === 'reciente') {
      notas.push('La medición de dentro es de hace ' + Math.round(interior.edadHoras) + ' h: es menos fiable.');
    }

    var prep = prepararHoras(e.horas, ahoraHora, u);
    var salidaHoras = prep.map(function (p) {
      var d = (interior && p.ah !== null) ? r1(ahRaw(interior.temp, interior.hr) - p.ah) : null;
      return { hora: p.h.hora, ahOut: r1(p.ah), deltaAh: d, apta: p.apta, razon: p.razon };
    });

    var res = {
      modo: modo, interior: interior, ventana: null, horas: salidaHoras,
      deshumidificador: null, nota: null
    };

    var ahIn = interior ? ahRaw(interior.temp, interior.hr) : null;
    function delta(p) { return ahIn - p.ah; }

    if (prep.length === 0) {
      notas.push('Falta la previsión del tiempo: no se puede recomendar una hora.');
      res.nota = notas.join(' ');
      res.deshumidificador = deshum(interior, [], u, delta);
      return res;
    }

    var aptas = prep.filter(function (p) { return p.apta; });
    var mes = e.mes;
    var frio = enLista(u.mesesFrios, mes);
    var calor = enLista(u.mesesCalor, mes);
    var ningunaApta = 'Ninguna hora de día (de ' + u.horaDesde + ' a ' + u.horaHasta + ' h) de las próximas 24 h es buena para ventilar: hay lluvia o viento.';

    // Ventanas de 1 y 2 horas consecutivas aptas
    var ventanas = [];
    for (var i = 0; i < prep.length; i++) {
      if (!prep[i].apta) continue;
      ventanas.push([prep[i]]);
      if (i + 1 < prep.length && prep[i + 1].apta && prep[i + 1].h.hora === siguienteHora(prep[i].h.hora)) {
        ventanas.push([prep[i], prep[i + 1]]);
      }
    }

    var elegida = null;
    var motivo = '';
    var tSupuesta = calor ? u.tDentroCalor : u.tDentro;
    var tDentro = interior ? interior.temp : tSupuesta;

    // clave de desempate por temperatura: mayor es mejor
    function claveTemp(w) {
      var t = media(w, function (p) { return p.h.temp; });
      if (frio && !calor) return t;
      if (calor && !frio) return -t;
      return 0;
    }
    // mejor: puntuación mayor (redondeada a 0,1), luego temperatura, luego más temprana
    function mejor(cands, puntua) {
      var best = null;
      var bs = null;
      var bt = null;
      for (var k = 0; k < cands.length; k++) {
        var s = Math.round(puntua(cands[k]) * 10) / 10;
        var t = claveTemp(cands[k]);
        if (best === null || s > bs || (s === bs && t > bt)) { best = cands[k]; bs = s; bt = t; }
      }
      return best;
    }

    if (interior) {
      var utiles = function (w) { return w.every(function (p) { return delta(p) >= u.deltaMin; }); };
      var doble = ventanas.filter(function (w) { return w.length === 2 && utiles(w); });
      var simple = ventanas.filter(function (w) { return w.length === 1 && utiles(w); });
      var cands = doble.length ? doble : simple;
      if (cands.length) {
        elegida = mejor(cands, function (w) { return media(w, delta); });
      } else if (aptas.length === 0) {
        notas.push(ningunaApta);
      } else {
        notas.push('Fuera hay tanta humedad como dentro: ventilar no secaría la casa.');
      }
    } else {
      notas.push('Sin medición de dentro: se elige la hora de día con el aire de fuera más seco y se supone que dentro hay unos ' + tSupuesta + '°.');
      if (aptas.length === 0) {
        notas.push(ningunaApta);
      } else {
        var unicas = ventanas.filter(function (w) { return w.length === 1; });
        var base;
        if (frio !== calor) {
          // En invierno (o en verano) la humedad de fuera cambia poco a lo largo del día:
          // entre las horas casi igual de secas, la más templada (o la más fresca).
          var minAh = Math.min.apply(null, unicas.map(function (w) { return w[0].ah; }));
          var casi = unicas.filter(function (w) { return w[0].ah - minAh <= u.toleranciaAh; });
          base = mejor(casi, function () { return 0; });
        } else {
          base = mejor(unicas, function (w) { return -w[0].ah; });
        }
        elegida = base;
        // amplía a 2 h si la hora contigua apta es casi igual de seca (≤ 0,5 g/m³ más)
        var dobles = ventanas.filter(function (w) {
          return w.length === 2 && (w[0] === base[0] || w[1] === base[0]);
        }).filter(function (w) {
          return Math.max(w[0].ah, w[1].ah) - base[0].ah <= 0.5;
        });
        if (dobles.length) elegida = mejor(dobles, function (w) { return -media(w, function (p) { return p.ah; }); });
      }
    }

    if (elegida) {
      var ahOut = media(elegida, function (p) { return p.ah; });
      var tOut = media(elegida, function (p) { return p.h.temp; });
      var hrOut = media(elegida, function (p) { return p.h.hr; });
      var dAh = interior ? media(elegida, delta) : null;
      var eficacia = null;
      if (interior) eficacia = dAh >= u.deltaFuerte ? 'muy eficaz' : 'recomendada';
      var hrDentro = hrDeAh(ahOut, tDentro);
      hrDentro = hrDentro === null ? null : r0(hrDentro);
      motivo = interior
        ? 'Fuera hay ' + coma(dAh) + ' g/m³ menos de agua que dentro'
        : 'Es la hora de día en que el aire de fuera trae menos agua' +
          (hrDentro === null ? '' : ': al entrar y calentarse a unos ' + tDentro + '° se queda en un ' + hrDentro + ' % de humedad');
      var dur = duracion(media(elegida, function (p) { return Math.abs(tDentro - p.h.temp); }));
      var ult = elegida[elegida.length - 1].h.hora;
      var sinDato = elegida.some(function (p) { return p.sinDato; });
      if (sinDato) notas.push('Falta la probabilidad de lluvia o el viento en alguna hora de la ventana.');
      res.ventana = {
        desde: elegida[0].h.hora.slice(11, 13) + ':00',
        hasta: siguienteHora(ult).slice(11, 13) + ':00',
        horas: elegida.map(function (p) { return p.h.hora; }),
        deltaAh: dAh === null ? null : r1(dAh),
        eficacia: eficacia,
        ahOut: r1(ahOut),
        tOut: r1(tOut),
        hrOut: r0(hrOut),
        hrAlCalentar: hrDentro,
        tDentro: tDentro,
        tDentroSupuesta: !interior,
        duracion: dur,
        motivo: motivo
      };
    }

    res.deshumidificador = deshum(interior, prep, u, delta);
    res.nota = notas.length ? notas.join(' ') : null;
    return res;
  }

  function deshum(interior, prep, u, delta) {
    if (!interior) return null;
    if (interior.hr >= u.hrConviene) {
      var hay = prep.slice(0, u.horasDeshum).some(function (p) { return p.apta && delta(p) >= u.deltaMin; });
      return hay ? null : 'conviene';
    }
    if (interior.hr >= u.hrOpcional) return 'opcional';
    return null;
  }

  return {
    UMBRALES: UMBRALES,
    humedadAbsoluta: humedadAbsoluta,
    puntoRocio: puntoRocio,
    hrAlCalentar: hrAlCalentar,
    ultimaInterior: ultimaInterior,
    recomendar: recomendar,
    horaLocal: horaLocal
  };
})();
