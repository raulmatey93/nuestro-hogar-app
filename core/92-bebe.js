// F7b · Bebé: calendario de vacunación infantil verificado, edad, tallas, lista de salida y avisos.
// Sin consejos médicos ni percentiles. Puro: la fecha de hoy llega por parámetro.
//
// Fuente del calendario (verificada leyendo el texto oficial el 2026-12-03):
//   Resolución de 13 de marzo de 2026, de la Conselleria de Sanidad, por la que se actualiza el calendario de
//   vacunaciones sistemáticas a lo largo de la vida (2026) en la Comunitat Valenciana, anexo 1.
//   DOGV núm. 10328 de 24/03/2026 (CVE DOGV-C-2026-8802).
// No se cargan porque el anexo no fija edad o fecha (dependen del preparado o de la campaña): rotavirus
// (2 o 3 dosis según la vacuna usada), hepatitis B al nacer (solo si la madre es AgHBs positiva o sin cribado),
// anticuerpo frente al VRS ("según pauta vigente") y la gripe (campaña anual de 6 a 71 meses).
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.bebe = (function () {
  var FUENTE_URL = 'https://dogv.gva.es/datos/2026/03/24/pdf/2026_8802_es.pdf';
  var FUENTE_COMPROBADA = '2026-12-03';
  var FUENTE_TEXTO = 'Resolución de 13/03/2026 de la Conselleria de Sanidad (DOGV 10328, 24/03/2026), anexo 1. ' +
    'Comprobado el ' + FUENTE_COMPROBADA + '. ' + FUENTE_URL;
  // Entró en vigor el día siguiente a su publicación; la MenACWY de los 4 meses es para nacidos desde el 1/1/2026.
  var MENACWY_NACIDOS_DESDE = '2026-01-01';
  var MENACWY_12M_DESDE = '2026-04-01';

  var HEXA = 'Hexavalente (hepatitis B, difteria, tétanos, tosferina y poliomielitis)';
  var NEUMO = 'Neumococo (VNC20)';
  var MENB = 'Meningococo B';
  var MENACWY = 'Meningococo ACWY';

  // meses: edad en meses cumplidos a la que toca; edad: texto tal cual para la persona.
  var CALENDARIO = [
    { nombre: HEXA, dosis: '1.ª dosis', meses: 2, edad: '2 meses' },
    { nombre: NEUMO, dosis: '1.ª dosis', meses: 2, edad: '2 meses' },
    { nombre: MENB, dosis: '1.ª dosis', meses: 2, edad: '2 meses' },
    { nombre: HEXA, dosis: '2.ª dosis', meses: 4, edad: '4 meses' },
    { nombre: NEUMO, dosis: '2.ª dosis', meses: 4, edad: '4 meses' },
    { nombre: MENB, dosis: '2.ª dosis', meses: 4, edad: '4 meses' },
    { nombre: MENACWY, dosis: '1.ª dosis', meses: 4, edad: '4 meses', nacidosDesde: MENACWY_NACIDOS_DESDE },
    { nombre: NEUMO, dosis: '3.ª dosis', meses: 6, edad: '6 meses' },
    { nombre: HEXA, dosis: '3.ª dosis', meses: 11, edad: '11 meses' },
    { nombre: NEUMO, dosis: '4.ª dosis', meses: 11, edad: '11 meses' },
    { nombre: 'Triple vírica (sarampión, rubeola y parotiditis)', dosis: '1.ª dosis', meses: 12, edad: '12 meses' },
    { nombre: MENB, dosis: '3.ª dosis', meses: 12, edad: '12 meses' },
    { nombre: MENACWY, dosis: '2.ª dosis', meses: 12, edad: '12 meses', fechaDesde: MENACWY_12M_DESDE },
    { nombre: 'Varicela', dosis: '1.ª dosis', meses: 15, edad: '15 meses' },
    // El anexo da un rango («entre los 2 y 4 años»): se pone la fecha del primer día del rango.
    { nombre: 'Tetravírica (sarampión, rubeola, parotiditis y varicela)', dosis: '2.ª dosis', meses: 24, edad: 'Entre los 2 y 4 años' }
  ];

  function partes(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? { a: +m[1], m: +m[2], d: +m[3] } : null;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /** Suma meses a 'YYYY-MM-DD'; si el día no existe en el mes de destino, el último día de ese mes. */
  function sumarMeses(iso, n) {
    var p = partes(iso);
    if (!p) return null;
    var total = p.a * 12 + (p.m - 1) + n;
    var a = Math.floor(total / 12), m = total % 12 + 1;
    var ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
    return a + '-' + pad(m) + '-' + pad(Math.min(p.d, ultimo));
  }

  function clave(nombre, dosis) { return NH.util.normalizeText(nombre) + '|' + NH.util.normalizeText(dosis); }

  /** Vacunas del calendario oficial con la fecha prevista desde el nacimiento: [{nombre, dosis, edad, fechaPrevista, fuente}]. */
  function calendario(nacimiento) {
    if (!partes(nacimiento)) return [];
    var out = [];
    CALENDARIO.forEach(function (v) {
      if (v.nacidosDesde && nacimiento < v.nacidosDesde) return;
      var fecha = sumarMeses(nacimiento, v.meses);
      if (v.fechaDesde && fecha < v.fechaDesde) return;
      out.push({ nombre: v.nombre, dosis: v.dosis, edad: v.edad, fechaPrevista: fecha, fuente: FUENTE_TEXTO });
    });
    return out;
  }

  /** Las del calendario que aún no están en la tabla Vacunas (por nombre y dosis). */
  function faltantes(vacunas, nacimiento) {
    var hay = {};
    (vacunas || []).forEach(function (v) { if (v) hay[clave(v.nombre, v.dosis)] = true; });
    return calendario(nacimiento).filter(function (v) { return !hay[clave(v.nombre, v.dosis)]; });
  }

  function diasEntre(a, b) { return NH.util.daysBetween(a, b); }

  /** Edad del bebé: { dias, semanas, meses, texto }. Hasta las 12 semanas en semanas; luego en meses; desde 2 años, años y meses. */
  function edad(nacimiento, hoy) {
    if (!partes(nacimiento) || !partes(hoy) || hoy < nacimiento) return null;
    var dias = diasEntre(nacimiento, hoy);
    var semanas = Math.floor(dias / 7);
    var p = partes(nacimiento), h = partes(hoy);
    var meses = (h.a - p.a) * 12 + (h.m - p.m) - (h.d < p.d ? 1 : 0);
    // Nacido un 31 y hoy fin de un mes más corto: el cumplemés cae el último día de ese mes.
    if (meses >= 0 && sumarMeses(nacimiento, meses + 1) <= hoy) meses += 1;
    var texto;
    if (dias < 7) texto = dias === 1 ? '1 día' : dias + ' días';
    else if (semanas < 12) texto = semanas === 1 ? '1 semana' : semanas + ' semanas';
    else if (meses < 24) texto = meses + ' meses';
    else {
      var anios = Math.floor(meses / 12), resto = meses % 12;
      texto = (anios === 1 ? '1 año' : anios + ' años') + (resto ? ' y ' + (resto === 1 ? '1 mes' : resto + ' meses') : '');
    }
    return { dias: dias, semanas: semanas, meses: meses, texto: texto };
  }

  /** El bebé: la persona con rol «bebé» (la primera por orden de creación). */
  function bebe(personas) {
    var lista = (personas || []).filter(function (p) { return p && !p.borrado && p.rol === 'bebé'; });
    lista.sort(function (a, b) { return String(a.creado || '').localeCompare(String(b.creado || '')); });
    return lista[0] || null;
  }

  /** Vacunas sin poner ordenadas por fecha prevista (sin fecha, al final). */
  function pendientes(vacunas) {
    return (vacunas || []).filter(function (v) { return v && !v.borrado && !v.fechaPuesta; })
      .sort(function (a, b) { return String(a.fechaPrevista || '9999').localeCompare(String(b.fechaPrevista || '9999')); });
  }

  /** Talla vigente de un tipo ('ropa'|'pañal'|'calzado'): la de `desde` más reciente que no sea futura; si todas son futuras, la más próxima. */
  function tallaVigente(tallas, tipo, hoy) {
    var delTipo = (tallas || []).filter(function (t) { return t && !t.borrado && t.tipo === tipo && t.valor; });
    if (!delTipo.length) return null;
    var cmp = function (a, b) { return String(a.desde || '').localeCompare(String(b.desde || '')) || String(a.creado || '').localeCompare(String(b.creado || '')); };
    delTipo.sort(cmp);
    var pasadas = delTipo.filter(function (t) { return !t.desde || t.desde <= hoy; });
    return pasadas.length ? pasadas[pasadas.length - 1] : delTipo[0];
  }

  /** Ids de la lista que hay que desmarcar al reiniciarla. */
  function paraReiniciar(items) {
    return (items || []).filter(function (i) { return i && !i.borrado && i.marcado; }).map(function (i) { return i.id; });
  }

  /** Items de una lista ordenados por `orden`. */
  function itemsLista(listas, lista) {
    return (listas || []).filter(function (i) { return i && !i.borrado && i.lista === lista; })
      .sort(function (a, b) { return (a.orden || 0) - (b.orden || 0) || String(a.creado || '').localeCompare(String(b.creado || '')); });
  }

  /** Avisos: vacuna sin poner prevista en la próxima semana (gravedad 2). */
  function avisos(datos, ctx) {
    var out = [];
    (datos.Vacunas || []).forEach(function (v) {
      if (!v || v.fechaPuesta || !v.fechaPrevista) return;
      var dias = diasEntre(ctx.hoy, v.fechaPrevista);
      if (dias < 0 || dias > 7) return;
      var cuando = dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : 'en ' + dias + ' días';
      out.push({
        clave: 'vacuna:' + v.id, gravedad: 2, titulo: 'Vacuna ' + cuando + ': ' + v.nombre + (v.dosis ? ', ' + v.dosis : ''),
        texto: 'Prevista el ' + NH.util.fechaTexto(v.fechaPrevista) + '.',
        ruta: '/bebe', accion: 'Ver', fecha: v.fechaPrevista
      });
    });
    return out;
  }

  return {
    FUENTE_URL: FUENTE_URL, FUENTE_COMPROBADA: FUENTE_COMPROBADA, FUENTE_TEXTO: FUENTE_TEXTO,
    calendario: calendario, faltantes: faltantes, sumarMeses: sumarMeses, edad: edad, bebe: bebe,
    pendientes: pendientes, tallaVigente: tallaVigente, paraReiniciar: paraReiniciar, itemsLista: itemsLista, avisos: avisos
  };
})();
