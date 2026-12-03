// F7b · Documentos (índice, etiquetas, vencimientos) y guardia de datos sensibles (tarjeta e IBAN).
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.sensibles = (function () {
  // Longitud de IBAN por país (registro SWIFT) de los países habituales en la zona de la familia.
  var LONG_IBAN = {
    AD: 24, AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20, ES: 24, FI: 18, FR: 27,
    GB: 22, GR: 27, HR: 21, HU: 28, IE: 22, IS: 26, IT: 27, LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MT: 31,
    NL: 18, NO: 15, PL: 28, PT: 25, RO: 24, SE: 24, SI: 19, SK: 24, SM: 27
  };

  /** Algoritmo de Luhn sobre una cadena de dígitos. */
  function luhn(digitos) {
    var suma = 0, doble = false;
    for (var i = digitos.length - 1; i >= 0; i--) {
      var d = digitos.charCodeAt(i) - 48;
      if (d < 0 || d > 9) return false;
      if (doble) { d *= 2; if (d > 9) d -= 9; }
      suma += d;
      doble = !doble;
    }
    return digitos.length > 0 && suma % 10 === 0;
  }

  /** IBAN con la longitud de su país y el dígito de control (módulo 97) correctos. Admite espacios y guiones. */
  function ibanValido(texto) {
    var s = String(texto === null || texto === undefined ? '' : texto).replace(/[\s-]/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(s)) return false;
    if (LONG_IBAN[s.slice(0, 2)] !== s.length) return false;
    var movido = s.slice(4) + s.slice(0, 4), resto = 0;
    for (var i = 0; i < movido.length; i++) {
      var c = movido.charCodeAt(i);
      var valor = c >= 65 ? String(c - 55) : movido.charAt(i); // A=10 … Z=35
      for (var j = 0; j < valor.length; j++) resto = (resto * 10 + (valor.charCodeAt(j) - 48)) % 97;
    }
    return resto === 1;
  }

  function esTarjeta(digitos) { return digitos.length >= 13 && digitos.length <= 19 && luhn(digitos); }

  function hayTarjeta(texto) {
    // 13–19 dígitos seguidos o separados por espacios o guiones, sin más dígitos pegados.
    var re = /(?<!\d)\d(?:[ -]?\d){12,18}(?![ -]?\d)/g, m;
    while ((m = re.exec(texto))) {
      var grupos = m[0].split(/[ -]/);
      // Con separadores, solo cuenta si se agrupa como una tarjeta (4-4-4-4…, o 4-6-5 / 4-6-4): así no saltan
      // los números de pedido (405-1234567-1234567) ni de factura simplificada (99-001-26000012345).
      // Si no, se mira cada grupo por separado, por si hay una tarjeta sin espacios junto a otro número.
      var comoTarjeta = grupos.length === 1 || /^\d{4}( \d{4}){2,3}( \d{1,4})?$|^\d{4}(-\d{4}){2,3}(-\d{1,4})?$|^\d{4}[ -]\d{6}[ -]\d{4,5}$/.test(m[0]);
      if (comoTarjeta ? esTarjeta(grupos.join('')) : grupos.some(esTarjeta)) return true;
    }
    return false;
  }

  function hayIban(texto) {
    var re = /(?<![A-Za-z0-9])[A-Za-z]{2}\d{2}(?:[ -]?[A-Za-z0-9]){11,30}/g, m;
    while ((m = re.exec(texto))) {
      var s = m[0].replace(/[ -]/g, '');
      // Si detrás del IBAN hay una palabra pegada por espacios, se prueba con cada longitud posible.
      for (var n = 15; n <= Math.min(34, s.length); n++) {
        if (ibanValido(s.slice(0, n))) return true;
      }
    }
    return false;
  }

  /** 'tarjeta' | 'iban' | null según lo que parezca el texto. */
  function detectar(texto) {
    if (typeof texto !== 'string' || texto.length < 13) return null;
    if (hayTarjeta(texto)) return 'tarjeta';
    if (hayIban(texto)) return 'iban';
    return null;
  }

  /** Mensaje para la persona. */
  function mensaje(tipo) {
    if (tipo === 'tarjeta') return 'Eso parece un número de tarjeta completo. No se guarda: quítalo y deja, como mucho, las 4 últimas cifras.';
    if (tipo === 'iban') return 'Eso parece un IBAN completo. No se guarda: quítalo y deja, como mucho, las 4 últimas cifras.';
    return '';
  }

  /** Primer campo de texto de un objeto de campos que dispara la guardia: { campo, tipo } o null. */
  function revisar(campos) {
    var c = campos || {};
    var claves = Object.keys(c);
    for (var i = 0; i < claves.length; i++) {
      var v = c[claves[i]];
      var tipo = typeof v === 'string' ? detectar(v) : (v && typeof v === 'object' ? detectar(JSON.stringify(v)) : null);
      if (tipo) return { campo: claves[i], tipo: tipo };
    }
    return null;
  }

  return { detectar: detectar, luhn: luhn, ibanValido: ibanValido, mensaje: mensaje, revisar: revisar };
})();

NH.documentos = (function () {
  var DIAS_AVISO = 30;

  function etiquetas(d) {
    var e = d && d.etiquetas;
    if (typeof e === 'string') { try { e = JSON.parse(e); } catch (x) { e = e.split(','); } }
    if (!Array.isArray(e)) return [];
    return e.map(function (t) { return String(t).trim(); }).filter(Boolean);
  }

  /** Todas las etiquetas usadas, sin repetir, ordenadas. */
  function todasEtiquetas(docs) {
    var vistas = {}, lista = [];
    (docs || []).forEach(function (d) {
      etiquetas(d).forEach(function (t) {
        var k = NH.util.normalizeText(t);
        if (!vistas[k]) { vistas[k] = true; lista.push(t); }
      });
    });
    return lista.sort(function (a, b) { return a.localeCompare(b, 'es'); });
  }

  /** Búsqueda por texto (título, tipo, etiquetas; las notas solo si el documento no es sensible) y etiqueta. */
  function filtrar(docs, q, etiqueta) {
    var n = NH.util.normalizeText(q);
    var e = NH.util.normalizeText(etiqueta);
    return (docs || []).filter(function (d) {
      if (!d || d.borrado) return false;
      var tags = etiquetas(d).map(NH.util.normalizeText);
      if (e && tags.indexOf(e) === -1) return false;
      if (!n) return true;
      var pajar = NH.util.normalizeText([d.titulo, d.tipo, tags.join(' '), d.sensible ? '' : d.notas].join(' '));
      return pajar.indexOf(n) !== -1;
    });
  }

  /** Estado del vencimiento: { dias } o null si no tiene. */
  function vencimiento(d, hoy) {
    if (!d || !d.vencimiento) return null;
    return { dias: NH.util.daysBetween(hoy, d.vencimiento) };
  }

  /** Avisos: documento que vence en ≤ 30 días (gravedad 2). */
  function avisos(datos, ctx) {
    var out = [];
    (datos.Documentos || []).forEach(function (d) {
      var v = vencimiento(d, ctx.hoy);
      if (!v || v.dias < 0 || v.dias > DIAS_AVISO) return;
      var cuando = v.dias === 0 ? 'vence hoy' : v.dias === 1 ? 'vence mañana' : 'vence en ' + v.dias + ' días';
      out.push({
        clave: 'documento-vence:' + d.id, gravedad: 2, titulo: '«' + d.titulo + '» ' + cuando,
        ruta: '/documentos', accion: 'Ver', fecha: d.vencimiento
      });
    });
    return out;
  }

  return { etiquetas: etiquetas, todasEtiquetas: todasEtiquetas, filtrar: filtrar, vencimiento: vencimiento, avisos: avisos };
})();
