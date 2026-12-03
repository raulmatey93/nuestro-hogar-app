// Gasolina: lectura de tickets de gasolinera (factura simplificada; Petroprix y similares) y resumen del mes.
// Sin APIs de plataforma: el texto llega ya extraído del PDF o del correo. No inventa: lo que no está queda vacío.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.gasolina = (function () {
  function round2(x) { return Math.round(x * 100) / 100; }
  function round3(x) { return Math.round(x * 1000) / 1000; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function num(s) { return parseFloat(String(s).replace(',', '.')); }

  // Del más concreto al más general: el primero que aparece en el ticket da el nombre.
  var COMBUSTIBLES = [
    [/\bAD\s*-?\s*BLUE\b/i, 'AdBlue'],
    [/\bGLP\b|\bAUTO\s*GAS\b/i, 'GLP'],
    [/\bGAS[OÓ]LEO\s*-?\s*B\b/i, 'Gasóleo B'],
    [/\b(?:GAS[OÓ]LEO|GASOIL|DI[EÉ]SEL)\b[^\n€\d]{0,16}(?:\+|\bPLUS\b|PREMIUM|[OÓ]PTIM|ULTIMATE|EFITEC|SUPRA|STAR)/i, 'Gasóleo Premium'],
    [/\bGAS[OÓ]LEO\b|\bGASOIL\b|\bDI[EÉ]SEL\b/i, 'Gasóleo A'],
    [/\b(?:SIN\s*PLOMO|S\s*\/?\s*P|GASOLINA|EFITEC|NEOTECH|ULTIMATE)\s*-?\s*98\b/i, 'Gasolina 98'],
    [/\b(?:SIN\s*PLOMO|S\s*\/?\s*P|GASOLINA|EFITEC|NEOTECH)\s*-?\s*95\b|\bE10\b|\bGASOLINA\b|\bSIN\s*PLOMO\b/i, 'Gasolina 95']
  ];

  var MARCAS = ['Petroprix', 'Repsol', 'Cepsa', 'Moeve', 'Galp', 'Shell', 'BP', 'Ballenoil', 'Plenoil', 'Petronor', 'Campsa',
    'Avia', 'Disa', 'Carrefour', 'Alcampo', 'Eroski', 'Costco', 'Esclatoil', 'Bonarea', 'Meroil', 'Valcarce', 'Gasexpress'];

  function fechaIso(y, m, d) {
    y = Number(y); m = Number(m); d = Number(d);
    if (y < 100) y += 2000;
    if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return '';
    return y + '-' + pad2(m) + '-' + pad2(d);
  }

  // Primera fecha tras la etiqueta FECHA o, si no hay, la primera del texto. AAAA-MM-DD o DD/MM/AAAA.
  function leerFecha(plano) {
    var res = [/\bFECHA\b\s*:?\s*/i, null];
    for (var i = 0; i < res.length; i++) {
      var desde = 0;
      if (res[i]) { var e = res[i].exec(plano); if (!e) continue; desde = e.index + e[0].length; }
      var trozo = plano.slice(desde, res[i] ? desde + 24 : plano.length);
      var a = /(?:^|[^\d])(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?!\d)/.exec(trozo);
      var b = /(?:^|[^\d])(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?!\d)/.exec(trozo);
      var f = a ? fechaIso(a[1], a[2], a[3]) : '';
      if (!f && b) f = fechaIso(b[3], b[2], b[1]);
      if (f) return f;
    }
    return '';
  }

  function leerHora(plano) {
    var m = /\bHORA\b\s*:?\s*([01]?\d|2[0-3])[:.h]([0-5]\d)/i.exec(plano) || /(?:^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/.exec(plano);
    return m ? pad2(Number(m[1])) + ':' + m[2] : '';
  }

  function leerFactura(plano) {
    var m = /\bF\.?\s*SIMP(?:LIFICADA)?\.?\s*(?:N[º°o.]*\s*)?:?\s*([A-Z0-9][A-Z0-9\/.-]{4,30}[A-Z0-9])/i.exec(plano) ||
      /\bFACTURA\s+SIMPLIFICADA\s*(?:N[º°o.]*)?\s*:?\s*([A-Z0-9][A-Z0-9\/.-]{4,30}[A-Z0-9])/i.exec(plano) ||
      /\bN[º°]\s*(?:DE\s*)?(?:TICKET|FACTURA)\s*:?\s*([A-Z0-9][A-Z0-9\/.-]{3,30}[A-Z0-9])/i.exec(plano);
    return m && /\d/.test(m[1]) ? m[1].toUpperCase() : '';
  }

  // Nombre de la estación: lo que va en mayúsculas al principio del ticket («PETROPRIX CIUDAD - AV. EJEMPLO»),
  // sin la dirección que a veces sigue en la misma línea.
  function leerEstacion(lineas) {
    for (var i = 0; i < lineas.length; i++) {
      var l = lineas[i];
      if (!/[A-ZÁÉÍÓÚÑ]{3}/.test(l)) continue;
      var toks = l.split(' '), out = [];
      for (var j = 0; j < toks.length; j++) {
        var t = toks[j];
        if (/[a-záéíóúüñ]/.test(t) || /^(CIF|NIF|C\.I\.F)/.test(t)) break;
        out.push(t);
      }
      var s = out.join(' ').replace(/[\s,.-]+$/, '').trim();
      return (s.length >= 3 ? s : l).slice(0, 60);
    }
    return '';
  }

  // Solo las marcas conocidas; si no, '' y se ve el nombre de la estación.
  function leerMarca(plano) {
    for (var i = 0; i < MARCAS.length; i++) {
      if (new RegExp('\\b' + MARCAS[i] + '\\b', 'i').test(plano)) return MARCAS[i];
    }
    return '';
  }

  // Números con decimales y su posición: «38.76», «-1.94», «1,669».
  function numeros(plano) {
    var re = /(?<![\w.,])(-?\d{1,4}[.,]\d{1,3})(?![\d.,]*\d)/g, m, out = [];
    while ((m = re.exec(plano))) {
      // Pesos y precios por kilo (la fruta de un ticket de supermercado) no son litros ni €/L.
      if (/^\s*(?:€|eur)?\s*\/?\s*kg\b/i.test(plano.slice(m.index + m[1].length, m.index + m[1].length + 8))) continue;
      var dec = m[1].length - Math.max(m[1].indexOf('.'), m[1].indexOf(',')) - 1;
      out.push({ v: num(m[1]), dec: dec, pos: m.index, fin: m.index + m[1].length });
    }
    return out;
  }

  // Litros × precio por litro = importe, en cualquier orden y con hasta cuatro números entre medias.
  function lineaCombustible(nums) {
    var mejor = null;
    for (var b = 0; b < nums.length; b++) {
      var p = nums[b];
      if (p.dec !== 3 || p.v < 0.4 || p.v > 4) continue;
      for (var a = Math.max(0, b - 4); a < Math.min(nums.length, b + 5); a++) {
        if (a === b || nums[a].v <= 0.3 || nums[a].v > 250) continue;
        for (var c = Math.max(0, b - 4); c < Math.min(nums.length, b + 5); c++) {
          if (c === a || c === b || nums[c].dec !== 2 || nums[c].v <= 0) continue;
          if (Math.abs(nums[a].v * p.v - nums[c].v) > Math.max(0.02, nums[c].v * 0.002)) continue;
          var cand = { litros: nums[a], precio: p, importe: nums[c] };
          // Mejor el orden habitual del ticket (litros, precio, importe).
          var orden = (a < b ? 0 : 1) + (b < c ? 0 : 1);
          if (!mejor || orden < mejor.orden) { mejor = cand; mejor.orden = orden; }
        }
      }
      if (mejor) return mejor;
    }
    return null;
  }

  function leerCombustible(trozo) {
    var primero = null;
    COMBUSTIBLES.forEach(function (c) {
      var m = c[0].exec(trozo);
      if (m && (!primero || m.index < primero.pos)) primero = { nombre: c[1], pos: m.index, texto: m[0] };
    });
    return primero;
  }

  /**
   * Lee un ticket de gasolinera. Devuelve { ok, motivos, estacion, marca, fecha, hora, factura, combustible,
   * litros, precioLitro, importe, descuento, total, otros }. ok solo si están combustible, litros, total y fecha.
   */
  function parse(texto) {
    var crudo = String(texto === null || texto === undefined ? '' : texto).replace(/ /g, ' ').replace(/\r/g, '');
    var lineas = crudo.split('\n').map(function (l) { return l.replace(/[ \t]+/g, ' ').trim(); }).filter(Boolean);
    var plano = lineas.join(' ');
    var out = {
      ok: false, motivos: [], estacion: leerEstacion(lineas), marca: '', fecha: leerFecha(plano), hora: leerHora(plano),
      factura: leerFactura(plano), combustible: '', litros: null, precioLitro: null, importe: null, descuento: null, total: null, otros: null
    };
    out.marca = leerMarca(plano);

    var nums = numeros(plano);
    var linea = lineaCombustible(nums);
    if (linea) {
      out.litros = round2(linea.litros.v);
      out.precioLitro = round3(linea.precio.v);
      out.importe = round2(linea.importe.v);
      var ini = Math.min(linea.litros.pos, linea.precio.pos, linea.importe.pos);
      var fin = Math.max(linea.litros.fin, linea.precio.fin, linea.importe.fin);
      var comb = leerCombustible(plano.slice(Math.max(0, ini - 40), fin + 40)) || leerCombustible(plano);
      out.combustible = comb ? comb.nombre : '';
    } else {
      var solo = leerCombustible(plano);
      out.combustible = solo ? solo.nombre : '';
    }

    var t = /(?<![A-Z])TOTAL\b(?:\s*(?:A\s+PAGAR|EUR|€|\(€\)|:))*\s*(?:(\d[.,]\d{3})\s+)?(-?\d{1,4}[.,]\d{2})(?![\d.,]*\d)/i.exec(plano) ||
      /(\d{1,4}[.,]\d{2})\s*EUR\b/i.exec(plano);
    if (t) out.total = round2(num(t[2] !== undefined ? t[2] : t[1]));
    if (out.total === null && out.importe !== null) {
      // Sin línea de total: el importe menos los descuentos que vengan detrás.
      var desc = 0;
      nums.forEach(function (n) { if (n.v < 0 && n.dec === 2 && linea && n.pos > linea.importe.pos) desc += n.v; });
      out.total = round2(out.importe + desc);
    }
    if (out.importe !== null && out.total !== null) {
      if (out.total < out.importe - 0.005) out.descuento = round2(out.importe - out.total);
      else if (out.total > out.importe + 0.005) out.otros = round2(out.total - out.importe);
    }

    if (!out.combustible) out.motivos.push('No se encuentra el combustible');
    if (out.litros === null) out.motivos.push('No se encuentran los litros y el precio por litro');
    if (out.total === null) out.motivos.push('No se encuentra el total');
    if (!out.fecha) out.motivos.push('No se encuentra la fecha');
    if (out.otros) out.motivos.push('El total incluye ' + String(out.otros.toFixed(2)).replace('.', ',') + ' € de otras cosas');
    out.ok = !!(out.combustible && out.litros !== null && out.total !== null && out.fecha);
    return out;
  }

  /** Campos de la tabla Repostajes a partir de lo leído. */
  function fila(t) {
    return {
      fecha: t.fecha || '', hora: t.hora || '', estacion: t.estacion || '', marca: t.marca || '', combustible: t.combustible || '',
      litros: t.litros, precioLitro: t.precioLitro, importe: t.importe, descuento: t.descuento, total: t.total, factura: t.factura || ''
    };
  }

  function vivos(rows) { return (rows || []).filter(function (r) { return r && !r.borrado; }); }

  /** El repostaje que ya está apuntado: misma factura o, sin ella, mismo día, hora (si ambas la tienen) y total. */
  function duplicado(repostajes, r) {
    var lista = vivos(repostajes);
    for (var i = 0; i < lista.length; i++) {
      var x = lista[i];
      if (r.factura && x.factura) { if (String(x.factura).toUpperCase() === String(r.factura).toUpperCase()) return x; continue; }
      if (x.fecha !== r.fecha || typeof x.total !== 'number' || typeof r.total !== 'number') continue;
      if (Math.abs(x.total - r.total) >= 0.005) continue;
      if (x.hora && r.hora && x.hora !== r.hora) continue;
      return x;
    }
    return null;
  }

  /**
   * Resumen de un mes 'AAAA-MM': { mes, repostajes (más recientes primero), n, total, litros, precioMedio }.
   * El precio medio es lo pagado entre los litros (con los descuentos), solo de los repostajes con litros.
   */
  function resumenMes(repostajes, mes) {
    var lista = vivos(repostajes).filter(function (r) { return String(r.fecha || '').slice(0, 7) === mes; });
    lista.sort(function (a, b) { return (String(b.fecha) + String(b.hora || '')).localeCompare(String(a.fecha) + String(a.hora || '')); });
    var total = 0, litros = 0, pagadoConLitros = 0;
    lista.forEach(function (r) {
      var pagado = typeof r.total === 'number' ? r.total : (typeof r.importe === 'number' ? r.importe : 0);
      total += pagado;
      if (typeof r.litros === 'number' && r.litros > 0) {
        // El precio medio cuenta solo el combustible: si el ticket trae un café, el importe del surtidor menos el descuento.
        var combustible = typeof r.importe === 'number' ? r.importe - (typeof r.descuento === 'number' ? r.descuento : 0) : pagado;
        litros += r.litros; pagadoConLitros += Math.min(pagado, combustible);
      }
    });
    return {
      mes: mes, repostajes: lista, n: lista.length, total: round2(total), litros: round2(litros),
      precioMedio: litros > 0 ? round3(pagadoConLitros / litros) : null
    };
  }

  return { parse: parse, fila: fila, duplicado: duplicado, resumenMes: resumenMes, COMBUSTIBLES: COMBUSTIBLES.map(function (c) { return c[1]; }) };
})();

// Lee un ticket subido desde la app (PDF o foto) y devuelve lo leído para rellenar el formulario. No guarda nada:
// ni el archivo (el temporal de Drive se borra al momento) ni el repostaje, que lo confirma la persona.
NH.acciones = NH.acciones || {};
NH.acciones['gasolina.leerTicket'] = {
  fn: function (env, who, payload) {
    var p = payload || {};
    var tipo = typeof p.tipo === 'string' ? p.tipo.toLowerCase() : '';
    if (['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].indexOf(tipo) < 0) {
      throw new NH.util.AppError('archivo_tipo', 'Sube el ticket en PDF o una foto (JPG, PNG o WebP).');
    }
    var datos = NH.archivos.validar({ nombre: typeof p.nombre === 'string' && p.nombre ? p.nombre : 'ticket', tipo: tipo, base64: p.base64, carpeta: 'Privado' });
    if (!env.deps || typeof env.deps.textoDeArchivo !== 'function') {
      throw new NH.util.AppError('ticket_no_disponible', 'Leer tickets no está activado en el servidor. Apúntalo a mano.');
    }
    var texto;
    try {
      texto = env.deps.textoDeArchivo({ tipo: datos.tipo, base64: datos.base64 });
    } catch (e) {
      if (typeof console !== 'undefined') console.error('gasolina.leerTicket: no se pudo convertir', e && e.message);
      throw new NH.util.AppError('ticket_no_disponible', 'No se ha podido leer el ticket. Inténtalo de nuevo o apúntalo a mano.');
    }
    if (!texto || !String(texto).replace(/\s+/g, '')) {
      throw new NH.util.AppError('datos_invalidos', 'El ticket no tiene texto legible. Prueba con una foto más nítida o apúntalo a mano.');
    }
    return { ticket: NH.gasolina.parse(String(texto)) };
  }
};
