// F4 · Casa: elementos, garantías, plantillas de mantenimiento e incidencias. Puro: recibe `hoy`.
// Las revisiones de la casa son tareas (Tareas con area='casa' y elementoId), no una tabla aparte.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.casa = (function () {
  var ESTADOS_INCIDENCIA = [
    { clave: 'abierta', etiqueta: 'Abierta' },
    { clave: 'en-curso', etiqueta: 'En curso' },
    { clave: 'resuelta', etiqueta: 'Resuelta' }
  ];

  function esFecha(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }

  // ¿Sigue vigente la garantía de `hoy` (o de la fecha que se pase, p. ej. la de una incidencia)?
  // diasRestantes: días hasta el fin (0 el último día), negativo si ya venció, null si no hay fecha.
  function garantia(elemento, hoy) {
    var hasta = elemento && elemento.garantiaHasta;
    if (!esFecha(hasta) || !esFecha(hoy)) return { vigente: false, diasRestantes: null };
    var dias = NH.util.daysBetween(hoy, hasta);
    return { vigente: dias >= 0, diasRestantes: dias };
  }

  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }

  // Texto corto de la garantía para la interfaz.
  function etiquetaGarantia(g) {
    if (!g || g.diasRestantes === null) return 'Sin garantía registrada';
    if (g.vigente) {
      if (g.diasRestantes === 0) return 'En garantía hasta hoy';
      return 'En garantía, quedan ' + plural(g.diasRestantes, 'día', 'días');
    }
    return 'Garantía vencida hace ' + plural(-g.diasRestantes, 'día', 'días');
  }

  // Revisiones típicas. La frecuencia es orientativa: manda el manual del fabricante o la normativa que corresponda.
  // palabras: para proponer las plantillas que encajan con el nombre o la categoría de un elemento.
  var PLANTILLAS = [
    ['Revisión de la caldera', 1, 'anio', ['caldera', 'calentador', 'gas']],
    ['Limpiar los filtros del aire acondicionado', 3, 'mes', ['aire', 'acondicionado', 'climatizacion', 'split']],
    ['Revisión del aire acondicionado', 1, 'anio', ['aire', 'acondicionado', 'climatizacion', 'split']],
    ['Comprobar el extintor', 1, 'anio', ['extintor', 'seguridad']],
    ['Probar los detectores de humo', 6, 'mes', ['detector', 'humo', 'alarma', 'seguridad']],
    ['Limpiar el filtro de la campana', 3, 'mes', ['campana', 'cocina', 'extractor']],
    ['Purgar los radiadores', 1, 'anio', ['radiador', 'calefaccion']],
    ['Limpiar los desagües y sifones', 6, 'mes', ['desague', 'fontaneria', 'bano', 'fregadero']],
    ['Vaciar y revisar el calentador de agua', 1, 'anio', ['termo', 'calentador', 'agua']],
    ['Revisar el tejado y los canalones', 1, 'anio', ['tejado', 'canalon', 'cubierta', 'exterior']],
    ['Revisar el sellado de ventanas y baños', 1, 'anio', ['ventana', 'sellado', 'silicona', 'bano']],
    ['Revisar el filtro de agua o el descalcificador', 6, 'mes', ['filtro', 'descalcificador', 'osmosis', 'agua']]
  ];

  function slug(s) {
    return NH.util.normalizeText(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  // [{ id, titulo, repetir, orientativa: true, palabras }]
  function plantillasMantenimiento() {
    return PLANTILLAS.map(function (p) {
      return {
        id: 'plantilla-' + slug(p[0]), titulo: p[0], orientativa: true,
        repetir: { cada: p[1], unidad: p[2], desde: 'completada' }, palabras: p[3]
      };
    });
  }

  // Plantillas que encajan con el elemento; si ninguna encaja, todas (para elegir a mano).
  function plantillasPara(elemento) {
    var texto = NH.util.normalizeText([elemento && elemento.nombre, elemento && elemento.categoria, elemento && elemento.marcaModelo].join(' '));
    var todas = plantillasMantenimiento();
    var encajan = todas.filter(function (p) {
      return p.palabras.some(function (w) { return texto.indexOf(w) !== -1; });
    });
    return encajan.length ? encajan : todas;
  }

  // Campos de la tarea de revisión que se crea desde una plantilla; la primera fecha es una propuesta editable.
  function tareaDesdePlantilla(plantilla, elemento, hoy) {
    var r = plantilla.repetir;
    var base = { repetir: r };
    return {
      titulo: plantilla.titulo, area: 'casa', elementoId: elemento ? elemento.id : '', responsable: 'ambos',
      prioridad: 'conveniente', fecha: NH.tareas.siguienteFecha(base, hoy), repetir: r, checklist: [],
      notas: '', estado: 'pendiente'
    };
  }

  // Revisiones (tareas de la casa) de un elemento, por fecha; las sin fecha, al final.
  function revisionesDe(elementoId, tareas) {
    return (tareas || []).filter(function (t) {
      return t && !t.borrado && t.area === 'casa' && t.elementoId === elementoId;
    }).sort(function (a, b) {
      return String(a.fecha || '9999-99-99').localeCompare(String(b.fecha || '9999-99-99')) ||
        String(a.titulo || '').localeCompare(String(b.titulo || ''), 'es');
    });
  }

  function estaAbierta(i) { return !!i && !i.borrado && i.estado !== 'resuelta' && !i.resueltaEn; }

  // Incidencias sin resolver, las más recientes primero.
  function incidenciasAbiertas(incidencias) {
    return (incidencias || []).filter(estaAbierta).sort(function (a, b) {
      return String(b.fecha || '').localeCompare(String(a.fecha || ''));
    });
  }

  return {
    ESTADOS_INCIDENCIA: ESTADOS_INCIDENCIA, garantia: garantia, etiquetaGarantia: etiquetaGarantia,
    plantillasMantenimiento: plantillasMantenimiento, plantillasPara: plantillasPara,
    tareaDesdePlantilla: tareaDesdePlantilla, revisionesDe: revisionesDe, estaAbierta: estaAbierta,
    incidenciasAbiertas: incidenciasAbiertas
  };
})();
