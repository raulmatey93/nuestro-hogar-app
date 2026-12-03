// F5 · Importación del CSV del banco: lectura tolerante, huella, duplicados, categorías y emparejamiento.
// Funciones puras. Importes como en Movimientos: gasto negativo, ingreso positivo. Fechas 'YYYY-MM-DD'.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.banco = (function () {
  var TOLERANCIA_DIAS = 3;     // fecha ±3 días al emparejar
  var ORIGENES_EMPAREJABLES = ['compra', 'factura', 'manual'];
  var MAX_FILAS_CABECERA = 20;

  function esNum(x) { return typeof x === 'number' && isFinite(x); }
  function cents(x) { return Math.round(x * 100); }
  function normal(s) { return NH.util.normalizeText(s); }
  function aDia(iso) { return Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z') / 86400000; }
  function vivos(lista) { return (lista || []).filter(function (f) { return f && !f.borrado; }); }

  // ---------- Lectura ----------

  /** Separa el texto en filas de celdas. Entiende comillas, comillas dobles escapadas y saltos dentro de comillas. */
  function trocear(texto, sep) {
    var filas = [], fila = [], campo = '', entre = false, i = 0, n = texto.length;
    while (i < n) {
      var c = texto.charAt(i);
      if (entre) {
        if (c === '"') {
          if (texto.charAt(i + 1) === '"') { campo += '"'; i += 2; continue; }
          entre = false; i++; continue;
        }
        campo += c; i++; continue;
      }
      if (c === '"' && campo === '') { entre = true; i++; continue; }
      if (c === sep) { fila.push(campo.trim()); campo = ''; i++; continue; }
      if (c === '\n') { fila.push(campo.trim()); filas.push(fila); fila = []; campo = ''; i++; continue; }
      campo += c; i++;
    }
    if (campo !== '' || fila.length) { fila.push(campo.trim()); filas.push(fila); }
    return filas;
  }

  function noVacia(f) { return f.some(function (c) { return c !== ''; }); }

  /** ';', ',' o tabulador: el que da filas con el mismo número de celdas en las primeras líneas. */
  function detectarSeparador(texto) {
    var muestra = texto.split('\n').slice(0, 25).join('\n');
    var mejor = ';', mejorPuntos = -1;
    [';', ',', '\t'].forEach(function (sep) {
      var filas = trocear(muestra, sep).filter(noVacia);
      if (!filas.length) return;
      var cuentas = {};
      filas.forEach(function (f) { cuentas[f.length] = (cuentas[f.length] || 0) + 1; });
      var moda = 0, veces = 0;
      Object.keys(cuentas).forEach(function (k) { if (cuentas[k] > veces) { veces = cuentas[k]; moda = Number(k); } });
      var puntos = moda > 1 ? moda * (veces / filas.length) : 0;
      if (puntos > mejorPuntos + 1e-9) { mejorPuntos = puntos; mejor = sep; }
    });
    return mejor;
  }

  function valida(a, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    var t = new Date(Date.UTC(a, m - 1, d));
    if (t.getUTCFullYear() !== a || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
    return t.toISOString().slice(0, 10);
  }

  /** dd/mm/aaaa, dd-mm-aa, dd.mm.aaaa o aaaa-mm-dd (con o sin hora) → 'YYYY-MM-DD'; si no es una fecha, null. */
  function parseFecha(s) {
    var t = String(s === null || s === undefined ? '' : s).trim(), m;
    if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[ T,].*)?$/.exec(t))) return valida(Number(m[1]), Number(m[2]), Number(m[3]));
    if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?:[ T,].*)?$/.exec(t))) {
      var y = Number(m[3]);
      if (m[3].length === 2) y += 2000;
      return valida(y, Number(m[2]), Number(m[1]));
    }
    return null;
  }

  /**
   * '1.234,56', '1,234.56', '-12,5', '12,50-', '(12,50)', '12,50 EUR' → número con 2 decimales; si no, null.
   * Un único separador seguido de exactamente 3 cifras (tras 1 a 3 cifras sin cero inicial) se toma como de miles.
   */
  function parseImporte(s) {
    if (typeof s === 'number') return isFinite(s) ? Math.round(s * 100) / 100 : null;
    var t = String(s === null || s === undefined ? '' : s).trim();
    if (!t) return null;
    var signo = 1;
    if (/^\(.*\)$/.test(t)) { signo = -1; t = t.slice(1, -1); }
    t = t.replace(/eur(os?)?/ig, '').replace(/[€$£\s]/g, '').replace(/^[−–]/, '-');
    if (t.charAt(0) === '-') { signo = -signo; t = t.slice(1); } else if (t.charAt(0) === '+') t = t.slice(1);
    if (t.slice(-1) === '-') { signo = -signo; t = t.slice(0, -1); } else if (t.slice(-1) === '+') t = t.slice(0, -1);
    if (!/^[0-9.,]+$/.test(t) || !/\d/.test(t)) return null;
    var comas = (t.match(/,/g) || []).length, puntos = (t.match(/\./g) || []).length;
    var decimal = null;
    if (comas && puntos) {
      decimal = t.lastIndexOf(',') > t.lastIndexOf('.') ? ',' : '.';
      if ((decimal === ',' ? comas : puntos) > 1) return null;
    } else if (comas || puntos) {
      var sepUnico = comas ? ',' : '.', veces = comas || puntos;
      var partes = t.split(sepUnico);
      if (veces > 1) decimal = null;
      else if (partes[1].length === 3 && /^[1-9]\d{0,2}$/.test(partes[0])) decimal = null;
      else decimal = sepUnico;
    }
    var entera = decimal ? t.slice(0, t.lastIndexOf(decimal)) : t;
    if (/[.,]/.test(entera) && !/^\d{1,3}([.,]\d{3})+$/.test(entera)) return null;
    var limpio = decimal === ',' ? t.replace(/\./g, '').replace(',', '.')
      : decimal === '.' ? t.replace(/,/g, '') : t.replace(/[.,]/g, '');
    var n = Number(limpio);
    if (!isFinite(n)) return null;
    var r = Math.round(n * 100) / 100 * signo;
    return r === 0 ? 0 : r;
  }

  var PRIORIDAD_CONCEPTO = [
    [/^concepto\b/, 0], [/^descripcion\b|^description\b/, 1], [/^movimiento\b/, 2], [/^detalle\b/, 3], [/^mas datos\b/, 3],
    [/^(observaciones?|comentarios?|referencia|beneficiario|texto)\b/, 4]
  ];

  /** Qué papel hace cada columna según su cabecera: {fecha, importe, cargo, abono, saldo, concepto:[…]} o null si faltan fecha o importe. */
  function columnasPorCabecera(celdas) {
    var res = { fecha: -1, importe: -1, cargo: -1, abono: -1, saldo: -1 }, prioFecha = 9, conceptos = [];
    celdas.forEach(function (celda, i) {
      var h = normal(celda).replace(/[^a-z0-9]+/g, ' ').trim();
      if (!h) return;
      if (/^(fecha|date|f)\b|\bfecha\b/.test(h)) {
        var p = /operacion|contab/.test(h) ? 0 : /valor/.test(h) ? 2 : 1;
        if (p < prioFecha) { prioFecha = p; res.fecha = i; }
        return;
      }
      if (/saldo|balance|disponible/.test(h)) { if (res.saldo < 0) res.saldo = i; return; }
      if (/importe|cantidad|monto|amount/.test(h) || h === 'valor') { if (res.importe < 0) res.importe = i; return; }
      if (/^(cargos?|debe|debito|gastos?|salidas?|retiradas?)\b/.test(h)) { if (res.cargo < 0) res.cargo = i; return; }
      if (/^(abonos?|haber|credito|ingresos?|entradas?)\b/.test(h)) { if (res.abono < 0) res.abono = i; return; }
      for (var k = 0; k < PRIORIDAD_CONCEPTO.length; k++) {
        if (PRIORIDAD_CONCEPTO[k][0].test(h)) { conceptos.push({ i: i, p: PRIORIDAD_CONCEPTO[k][1] }); return; }
      }
    });
    conceptos.sort(function (a, b) { return a.p - b.p || a.i - b.i; });
    res.concepto = conceptos.slice(0, 2).map(function (c) { return c.i; }).sort(function (a, b) { return a - b; });
    var hayImporte = res.importe >= 0 || res.cargo >= 0 || res.abono >= 0;
    return res.fecha >= 0 && hayImporte ? res : null;
  }

  /** Sin cabecera reconocible: columna de fechas, primera numérica como importe y la de texto más largo como concepto. */
  function columnasPorDatos(filas) {
    var muestra = filas.slice(0, 30), ancho = 0;
    muestra.forEach(function (f) { if (f.length > ancho) ancho = f.length; });
    var cols = [];
    for (var i = 0; i < ancho; i++) {
      var fechas = 0, numeros = 0, largo = 0, llenas = 0;
      muestra.forEach(function (f) {
        var v = f[i] || '';
        if (!v) return;
        llenas++;
        if (parseFecha(v) !== null) fechas++; else if (parseImporte(v) !== null) numeros++;
        largo += v.length;
      });
      cols.push({ i: i, fechas: llenas ? fechas / llenas : 0, numeros: llenas ? numeros / llenas : 0, largo: llenas ? largo / llenas : 0, llenas: llenas });
    }
    var fecha = cols.filter(function (c) { return c.fechas >= 0.6; })[0];
    var nums = cols.filter(function (c) { return c.numeros >= 0.6; });
    var texto = cols.filter(function (c) { return c.fechas < 0.6 && c.numeros < 0.6 && c.llenas; })
      .sort(function (a, b) { return b.largo - a.largo; })[0];
    if (!fecha || !nums.length) return null;
    return { fecha: fecha.i, importe: nums[0].i, cargo: -1, abono: -1, saldo: nums[1] ? nums[1].i : -1, concepto: texto ? [texto.i] : [] };
  }

  function etiquetasColumnas(filas, filaCabecera) {
    var ancho = 0;
    filas.slice(0, 30).forEach(function (f) { if (f.length > ancho) ancho = f.length; });
    var cab = filaCabecera >= 0 ? filas[filaCabecera] : [];
    var res = [];
    for (var i = 0; i < ancho; i++) res.push(cab && cab[i] ? cab[i] : 'Columna ' + (i + 1));
    return res;
  }

  function limpiaConcepto(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

  /**
   * Lee el CSV del banco. `opciones.columnas` ({fecha, importe, concepto:[…], cargo, abono}, índices desde 0) y
   * `opciones.filaCabecera` (índice, o -1 si no hay) fijan el mapeo a mano; `opciones.separador` fuerza el separador.
   * Devuelve {filas:[{fecha, importe, concepto, saldo, linea}], descartadas:[{linea, motivo}], separador, columnas,
   * etiquetas, muestra, requiereMapeo}. Si no se reconocen fecha e importe, `filas` va vacío y `requiereMapeo` es true.
   */
  function leerCsv(texto, opciones) {
    opciones = opciones || {};
    var t = String(texto === null || texto === undefined ? '' : texto).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    var separador = opciones.separador || detectarSeparador(t);
    var todas = trocear(t, separador);
    var res = { filas: [], descartadas: [], separador: separador, columnas: null, etiquetas: [], muestra: todas.filter(noVacia).slice(0, 6), requiereMapeo: false };
    if (!todas.some(noVacia)) { res.requiereMapeo = true; return res; }

    var cols = null, cabecera = -1;
    if (opciones.columnas) {
      cols = {
        fecha: opciones.columnas.fecha, importe: esNum(opciones.columnas.importe) ? opciones.columnas.importe : -1,
        cargo: esNum(opciones.columnas.cargo) ? opciones.columnas.cargo : -1, abono: esNum(opciones.columnas.abono) ? opciones.columnas.abono : -1,
        saldo: esNum(opciones.columnas.saldo) ? opciones.columnas.saldo : -1, concepto: opciones.columnas.concepto || []
      };
      cabecera = esNum(opciones.filaCabecera) ? opciones.filaCabecera : -1;
    } else {
      for (var i = 0; i < Math.min(todas.length, MAX_FILAS_CABECERA) && !cols; i++) {
        var c = columnasPorCabecera(todas[i]);
        if (c) { cols = c; cabecera = i; }
      }
      if (!cols) cols = columnasPorDatos(todas);
    }
    // Sin columnas reconocidas, la primera fila sin fechas ni cifras sirve de cabecera sugerida para el mapeo a mano.
    res.filaCabecera = cabecera;
    if (cabecera < 0 && !opciones.columnas) {
      for (var g = 0; g < Math.min(todas.length, MAX_FILAS_CABECERA); g++) {
        if (noVacia(todas[g]) && !todas[g].some(function (x) { return parseFecha(x) !== null || parseImporte(x) !== null; })) { res.filaCabecera = g; break; }
      }
    }
    res.etiquetas = etiquetasColumnas(todas, res.filaCabecera);
    if (!cols || !esNum(cols.fecha) || cols.fecha < 0) { res.requiereMapeo = true; return res; }
    res.columnas = cols;

    for (var r = cabecera + 1; r < todas.length; r++) {
      var f = todas[r], linea = r + 1;
      var fecha = parseFecha(f[cols.fecha]);
      var llenas = f.filter(function (x) { return x !== ''; }).length;
      var importe = cols.importe >= 0 ? parseImporte(f[cols.importe]) : null;
      if (importe === null && (cols.cargo >= 0 || cols.abono >= 0)) {
        var cargo = cols.cargo >= 0 ? parseImporte(f[cols.cargo]) : null;
        var abono = cols.abono >= 0 ? parseImporte(f[cols.abono]) : null;
        if (cargo !== null || abono !== null) importe = Math.round(((abono === null ? 0 : Math.abs(abono)) - (cargo === null ? 0 : Math.abs(cargo))) * 100) / 100;
      }
      if (fecha === null || importe === null) {
        if (llenas >= 2) res.descartadas.push({ linea: linea, motivo: fecha === null ? 'fecha' : 'importe' });
        continue;
      }
      var vistos = {}, partes = [];
      (cols.concepto || []).forEach(function (i2) {
        var v = limpiaConcepto(f[i2]);
        if (v && !vistos[v]) { vistos[v] = true; partes.push(v); }
      });
      res.filas.push({
        fecha: fecha, importe: importe, concepto: partes.join(' ') || 'Movimiento del banco',
        saldo: cols.saldo >= 0 ? parseImporte(f[cols.saldo]) : null, linea: linea
      });
    }
    if (!res.filas.length && !opciones.columnas) res.requiereMapeo = true;
    return res;
  }

  // ---------- Huella y duplicados ----------

  function conceptoNormal(s) { return normal(s).replace(/[^a-z0-9]+/g, ' ').trim(); }

  function hash(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }

  /** Huella determinista: fecha + importe + concepto normalizado + ordinal (0 por defecto; 1, 2… para repeticiones el mismo día). */
  function huella(mov) {
    return 'csv-' + hash(String(mov.fecha).slice(0, 10) + '|' + cents(mov.importe) + '|' + conceptoNormal(mov.concepto) + '|' + (mov.ordinal || 0));
  }

  /**
   * Añade `ordinal` y `huella` a cada línea: dos líneas idénticas el mismo día reciben ordinales 0 y 1.
   * Las que ya traen huella (de un paso anterior) se respetan: recalcular sobre un subconjunto cambiaría los ordinales.
   */
  function conHuellas(leidos) {
    var vistos = {};
    return (leidos || []).map(function (l) {
      if (l.huella) return l;
      var k = String(l.fecha).slice(0, 10) + '|' + cents(l.importe) + '|' + conceptoNormal(l.concepto);
      var ordinal = vistos[k] || 0;
      vistos[k] = ordinal + 1;
      var copia = {};
      Object.keys(l).forEach(function (p) { copia[p] = l[p]; });
      copia.ordinal = ordinal;
      copia.huella = huella(copia);
      return copia;
    });
  }

  /** Separa lo que ya está importado (huella conocida) de lo nuevo. `existentes` son filas de Movimientos. */
  function nuevos(leidos, existentes) {
    var conocidas = {};
    vivos(existentes).forEach(function (m) { if (m.huella) conocidas[m.huella] = true; });
    var res = { nuevos: [], duplicados: [] };
    conHuellas(leidos).forEach(function (l) { (conocidas[l.huella] ? res.duplicados : res.nuevos).push(l); });
    return res;
  }

  // ---------- Categorías ----------

  function palabras(cat) {
    var v = cat.palabrasClave;
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = v.split(','); } }
    return Array.isArray(v) ? v : [];
  }

  /** Id de la categoría cuya palabra clave aparece en el concepto (gana la palabra más larga); '' si ninguna. */
  function categorizar(concepto, categorias) {
    var c = ' ' + conceptoNormal(concepto) + ' ';
    var mejor = '', largo = 0;
    vivos(categorias).forEach(function (cat) {
      palabras(cat).forEach(function (p) {
        var k = conceptoNormal(p);
        if (k.length < 2 || k.length <= largo) return;
        if (c.indexOf(' ' + k) >= 0) { mejor = cat.id; largo = k.length; }
      });
    });
    return mejor;
  }

  // ---------- Emparejamiento ----------

  function cercano(a, b) { return Math.abs(cents(a) - cents(b)) <= 1; }

  /** Parejas por asignación voluntaria: primero las de menor distancia en días; cada elemento se usa una sola vez. */
  function asignar(candidatos) {
    candidatos.sort(function (a, b) { return a.dias - b.dias || a.orden - b.orden; });
    var usadosL = {}, usadosD = {}, res = [];
    candidatos.forEach(function (c) {
      if (usadosL[c.l] || usadosD[c.d]) return;
      usadosL[c.l] = true; usadosD[c.d] = true; res.push(c);
    });
    return res;
  }

  /**
   * Propone parejas para no contar dos veces lo ya registrado (importe ±0,01 €, fecha ±3 días):
   *  - parejas: línea del banco con un movimiento propio de compra, factura o gasto manual sin huella;
   *  - facturas: línea del banco con una factura sin pagar (por su fecha de cargo). Si se pasan `servicios`, indica `domiciliada`.
   * Solo mira gastos. Nada se escribe: la persona confirma.
   */
  function emparejar(leidos, movimientos, facturas, servicios) {
    var lineas = conHuellas(leidos).filter(function (l) { return esNum(l.importe) && l.importe < 0; });
    var movs = vivos(movimientos).filter(function (m) {
      return ORIGENES_EMPAREJABLES.indexOf(m.origen) >= 0 && !m.huella && esNum(m.importe) && m.importe < 0 && /^\d{4}-/.test(m.fecha || '');
    });
    var candidatos = [];
    lineas.forEach(function (l, li) {
      movs.forEach(function (m, mi) {
        var dias = Math.abs(aDia(l.fecha) - aDia(m.fecha));
        if (dias <= TOLERANCIA_DIAS && cercano(l.importe, m.importe)) candidatos.push({ l: li, d: mi, dias: dias, orden: li * 10000 + mi });
      });
    });
    var parejas = asignar(candidatos).map(function (c) {
      return { huella: lineas[c.l].huella, leido: lineas[c.l], movimientoId: movs[c.d].id, origen: movs[c.d].origen, dias: c.dias };
    });
    var emparejadas = {};
    parejas.forEach(function (p) { emparejadas[p.huella] = true; });

    var conMovimiento = {};
    vivos(movimientos).forEach(function (m) { if (m.facturaId) conMovimiento[m.facturaId] = true; });
    var porServicio = {};
    vivos(servicios).forEach(function (s) { porServicio[s.id] = s; });
    var pendientes = vivos(facturas).filter(function (f) {
      return !f.fechaPago && !f.movimientoId && !conMovimiento[f.id] && esNum(f.importe) && /^\d{4}-/.test(f.cargoPrevisto || f.emision || '');
    });
    var libres = lineas.filter(function (l) { return !emparejadas[l.huella]; });
    var cand2 = [];
    libres.forEach(function (l, li) {
      pendientes.forEach(function (f, fi) {
        var dias = Math.abs(aDia(l.fecha) - aDia(f.cargoPrevisto || f.emision));
        if (dias <= TOLERANCIA_DIAS && cercano(-l.importe, f.importe)) cand2.push({ l: li, d: fi, dias: dias, orden: li * 10000 + fi });
      });
    });
    var porFactura = asignar(cand2).map(function (c) {
      var s = porServicio[pendientes[c.d].servicioId];
      return { huella: libres[c.l].huella, leido: libres[c.l], facturaId: pendientes[c.d].id, domiciliada: !!(s && s.domiciliada), dias: c.dias };
    });
    return { parejas: parejas, facturas: porFactura };
  }

  /**
   * Facturas domiciliadas sin pagar cuyo cargo previsto cae dentro de lo que cubre el CSV (de la primera fecha a tres días
   * antes de la última, para que la ventana de ±3 días esté entera) y no tiene ninguna línea del banco con ese importe.
   * Sin importe conocido (ni de la factura ni estimado del servicio) no se puede afirmar nada y no se incluye.
   */
  function cargosAusentes(leidos, facturas, servicios) {
    var lineas = (leidos || []).filter(function (l) { return esNum(l.importe) && /^\d{4}-/.test(l.fecha || ''); });
    if (!lineas.length) return [];
    var fechas = lineas.map(function (l) { return l.fecha; }).sort();
    var desde = aDia(fechas[0]), hasta = aDia(fechas[fechas.length - 1]) - TOLERANCIA_DIAS;
    var porServicio = {};
    vivos(servicios).forEach(function (s) { porServicio[s.id] = s; });
    var ids = [];
    vivos(facturas).forEach(function (f) {
      var s = porServicio[f.servicioId];
      if (!s || !s.domiciliada || f.fechaPago || f.movimientoId || !/^\d{4}-/.test(f.cargoPrevisto || '')) return;
      var dia = aDia(f.cargoPrevisto);
      if (dia < desde || dia > hasta) return;
      var importe = esNum(f.importe) ? f.importe : (esNum(s.importeEstimado) ? s.importeEstimado : null);
      if (importe === null) return;
      var hay = lineas.some(function (l) { return l.importe < 0 && Math.abs(aDia(l.fecha) - dia) <= TOLERANCIA_DIAS && cercano(-l.importe, importe); });
      if (!hay) ids.push(f.id);
    });
    return ids;
  }

  return {
    leerCsv: leerCsv, parseFecha: parseFecha, parseImporte: parseImporte, huella: huella, conHuellas: conHuellas,
    nuevos: nuevos, categorizar: categorizar, emparejar: emparejar, cargosAusentes: cargosAusentes
  };
})();
