// F4 · Tareas y rutinas: recurrencia, clasificación, avisos y rutinas sugeridas. Puro: recibe `hoy`, nunca llama a Date.now().
//
// Formato de `repetir` (JSON en la columna Tareas.repetir; sin `repetir` la tarea es puntual):
//   { cada: 2, unidad: 'dia' | 'semana' | 'mes' | 'anio', desde: 'completada' | 'fija' }
//   - cada: entero ≥ 1.
//   - desde 'completada': la siguiente fecha se cuenta desde el día en que se hace (una rutina que se retrasa se desplaza).
//   - desde 'fija': la siguiente fecha es la próxima ocurrencia del calendario original posterior a hoy (nunca acumula
//     las que se saltaron). Las ocurrencias se cuentan siempre desde la fecha original (31 ene + 1 mes → 28 feb y luego 31 mar).
// checklist (JSON): [{ texto, hecho }]. estado: 'pendiente' (o vacío) | 'hecha'. Una tarea con repetición nunca queda 'hecha'.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.tareas = (function () {
  var UNIDADES = ['dia', 'semana', 'mes', 'anio'];
  var DIAS_SEMANA = 7;
  var MAX_HOY = 5;
  var NIVELES = { urgente: 0, conveniente: 1, opcional: 2 };

  var AREAS = [
    { clave: 'hogar', etiqueta: 'Hogar' },
    { clave: 'casa', etiqueta: 'Casa y mantenimiento' },
    { clave: 'bebe', etiqueta: 'Bebé' },
    { clave: 'piscina', etiqueta: 'Piscina' },
    { clave: 'otra', etiqueta: 'Otra' }
  ];

  // ---------- fechas ----------

  function esFecha(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }

  function diasEntre(a, b) { return NH.util.daysBetween(a, b); }

  // Suma meses recortando al fin de mes (31 ene + 1 mes → 28 o 29 feb).
  function sumarMeses(iso, n) {
    var a = +iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10);
    var total = a * 12 + (m - 1) + n;
    var na = Math.floor(total / 12), nm = total % 12;
    var ultimo = new Date(Date.UTC(na, nm + 1, 0)).getUTCDate();
    var dia = Math.min(d, ultimo);
    return ('0000' + na).slice(-4) + '-' + ('0' + (nm + 1)).slice(-2) + '-' + ('0' + dia).slice(-2);
  }

  // k-ésima ocurrencia desde un ancla.
  function ocurrencia(ancla, r, k) {
    var n = r.cada * k;
    if (r.unidad === 'dia') return NH.util.addDays(ancla, n);
    if (r.unidad === 'semana') return NH.util.addDays(ancla, n * DIAS_SEMANA);
    if (r.unidad === 'mes') return sumarMeses(ancla, n);
    return sumarMeses(ancla, n * 12);
  }

  // ---------- lectura defensiva ----------

  function leerJson(v) {
    if (typeof v !== 'string') return v;
    if (!v) return null;
    try { return JSON.parse(v); } catch (e) { return null; }
  }

  function unidadNormal(u) {
    var t = NH.util.normalizeText(u);
    var m = {
      dia: 'dia', dias: 'dia', semana: 'semana', semanas: 'semana', mes: 'mes', meses: 'mes',
      ano: 'anio', anos: 'anio', anio: 'anio', anios: 'anio'
    };
    return Object.prototype.hasOwnProperty.call(m, t) ? m[t] : null;
  }

  // → { cada, unidad, desde } válido, o null si la tarea es puntual o el formato no sirve.
  function normalizarRepetir(rep) {
    var r = leerJson(rep);
    if (!r || typeof r !== 'object') return null;
    var unidad = unidadNormal(r.unidad);
    if (!unidad) return null;
    var cada = Math.floor(Number(r.cada));
    if (!isFinite(cada) || cada < 1) cada = 1;
    return { cada: cada, unidad: unidad, desde: r.desde === 'fija' ? 'fija' : 'completada' };
  }

  function esRutina(t) { return !!(t && normalizarRepetir(t.repetir)); }

  function leerChecklist(t) {
    var c = leerJson(t && t.checklist);
    if (!Array.isArray(c)) return [];
    return c.map(function (x) {
      if (typeof x === 'string') return { texto: x, hecho: false };
      return { texto: String((x && x.texto) || ''), hecho: !!(x && x.hecho) };
    }).filter(function (x) { return x.texto; });
  }

  function desmarcar(t) {
    return leerChecklist(t).map(function (x) { return { texto: x.texto, hecho: false }; });
  }

  // ---------- recurrencia ----------

  // Fecha de la siguiente vez, dado que se completa (o salta) en `fechaCompletada`. null si es puntual.
  function siguienteFecha(tarea, fechaCompletada) {
    var r = normalizarRepetir(tarea && tarea.repetir);
    if (!r) return null;
    if (r.desde !== 'fija' || !esFecha(tarea.fecha)) return ocurrencia(fechaCompletada, r, 1);
    var ancla = tarea.fecha, k;
    if (r.unidad === 'dia' || r.unidad === 'semana') {
      var paso = r.cada * (r.unidad === 'semana' ? DIAS_SEMANA : 1);
      k = Math.max(1, Math.floor(diasEntre(ancla, fechaCompletada) / paso));
    } else {
      var meses = (+fechaCompletada.slice(0, 4) - +ancla.slice(0, 4)) * 12 + (+fechaCompletada.slice(5, 7) - +ancla.slice(5, 7));
      k = Math.max(1, Math.floor(meses / (r.cada * (r.unidad === 'anio' ? 12 : 1))) - 1);
    }
    var guarda = 0;
    while (ocurrencia(ancla, r, k) <= fechaCompletada && guarda++ < 100000) k++;
    return ocurrencia(ancla, r, k);
  }

  // Hacer la tarea. Cualquiera puede completarla, sea cual sea el responsable.
  // → { cambios: campos de la MISMA fila, historial: fila nueva de HistorialTareas }.
  function completar(tarea, opts) {
    opts = opts || {};
    var hoy = opts.hoy;
    var historial = {
      tareaId: tarea.id, titulo: tarea.titulo || '', hechaPor: opts.personaId || '', fecha: hoy, nota: opts.nota || ''
    };
    var siguiente = siguienteFecha(tarea, hoy);
    if (siguiente) {
      return {
        cambios: { ultimaVez: hoy, fecha: siguiente, checklist: desmarcar(tarea), estado: 'pendiente' },
        historial: historial
      };
    }
    return { cambios: { estado: 'hecha', ultimaVez: hoy }, historial: historial };
  }

  // «Saltar esta vez»: pasa a la siguiente fecha sin anotar historial. null si la tarea es puntual.
  function saltar(tarea, hoy) {
    var siguiente = siguienteFecha(tarea, hoy);
    if (!siguiente) return null;
    return { cambios: { fecha: siguiente, checklist: desmarcar(tarea) } };
  }

  // ---------- estado y clasificación ----------

  function estaHecha(t) { return !!t && t.estado === 'hecha'; }

  function estaPausada(t, hoy) { return !!(t && esFecha(t.pausadaHasta) && t.pausadaHasta > hoy); }

  // ausencia: { desde, hasta } de los Ajustes. Con solo uno de los dos extremos, el otro queda abierto.
  function enAusencia(ausencia, hoy) {
    var a = leerJson(ausencia);
    if (a && typeof a === 'object' && a.valor) a = leerJson(a.valor);
    if (!a || typeof a !== 'object') return false;
    var desde = esFecha(a.desde) ? a.desde : '', hasta = esFecha(a.hasta) ? a.hasta : '';
    if (!desde && !hasta) return false;
    return (!desde || desde <= hoy) && (!hasta || hoy <= hasta);
  }

  // 'urgente' (prioridad urgente y fecha ≤ hoy) | 'conveniente' (fecha ≤ hoy + 7) | 'opcional' (el resto).
  function clasificar(tarea, hoy) {
    var fecha = tarea && esFecha(tarea.fecha) ? tarea.fecha : null;
    if (!fecha) return 'opcional';
    if (tarea.prioridad === 'urgente' && fecha <= hoy) return 'urgente';
    if (fecha <= NH.util.addDays(hoy, DIAS_SEMANA)) return 'conveniente';
    return 'opcional';
  }

  function porUrgenciaYFecha(hoy) {
    return function (a, b) {
      return (NIVELES[clasificar(a, hoy)] - NIVELES[clasificar(b, hoy)]) ||
        String(a.fecha || '9999-99-99').localeCompare(String(b.fecha || '9999-99-99')) ||
        String(a.titulo || '').localeCompare(String(b.titulo || ''), 'es');
    };
  }

  // Tareas pendientes, no pausadas y, en ausencia, sin rutinas.
  function visibles(tareas, hoy, ausente) {
    return (tareas || []).filter(function (t) {
      return t && !t.borrado && !estaHecha(t) && !estaPausada(t, hoy) && !(ausente && esRutina(t));
    });
  }

  // Lo de «Hoy»: tareas con fecha ≤ hoy, por urgencia y fecha, máximo 5. `opts.ausencia`: Ajustes `ausencia`.
  function paraHoy(tareas, hoy, opts) {
    var ausente = enAusencia(opts && opts.ausencia, hoy);
    return visibles(tareas, hoy, ausente)
      .filter(function (t) { return esFecha(t.fecha) && t.fecha <= hoy; })
      .sort(porUrgenciaYFecha(hoy))
      .slice(0, MAX_HOY);
  }

  // Para la pantalla: cada tarea cae en un solo grupo (una vencida aparece una vez).
  function agrupar(tareas, hoy, opts) {
    var ausente = enAusencia(opts && opts.ausencia, hoy);
    var g = { urgente: [], semana: [], masAdelante: [], sinFecha: [], pausadas: [] };
    (tareas || []).forEach(function (t) {
      if (!t || t.borrado || estaHecha(t)) return;
      if (estaPausada(t, hoy) || (ausente && esRutina(t))) { g.pausadas.push(t); return; }
      var nivel = clasificar(t, hoy);
      if (nivel === 'urgente') g.urgente.push(t);
      else if (nivel === 'conveniente') g.semana.push(t);
      else if (esFecha(t.fecha)) g.masAdelante.push(t);
      else g.sinFecha.push(t);
    });
    var orden = porUrgenciaYFecha(hoy);
    Object.keys(g).forEach(function (k) { g[k].sort(orden); });
    return g;
  }

  // Texto de plazo: 'Vencida hace 3 días', 'Hoy', 'Mañana', 'En 4 días'; null si queda lejos (usa la fecha).
  function textoPlazo(fecha, hoy) {
    if (!esFecha(fecha)) return null;
    var d = diasEntre(hoy, fecha);
    if (d < -1) return 'Vencida hace ' + (-d) + ' días';
    if (d === -1) return 'Vencida ayer';
    if (d === 0) return 'Hoy';
    if (d === 1) return 'Mañana';
    if (d <= DIAS_SEMANA) return 'En ' + d + ' días';
    return null;
  }

  // 'Cada semana, desde que se hace' / 'Cada 3 meses, en fecha fija'. '' si es puntual.
  function etiquetaRepetir(rep) {
    var r = normalizarRepetir(rep);
    if (!r) return '';
    var nombres = {
      dia: ['día', 'días', 'Cada día'], semana: ['semana', 'semanas', 'Cada semana'],
      mes: ['mes', 'meses', 'Cada mes'], anio: ['año', 'años', 'Cada año']
    }[r.unidad];
    var base = r.cada === 1 ? nombres[2] : 'Cada ' + r.cada + ' ' + nombres[1];
    return base + (r.desde === 'fija' ? ', en fecha fija' : ', desde que se hace');
  }

  // ---------- avisos de «Necesita atención» ----------

  // Solo las urgentes (prioridad urgente y fecha ≤ hoy). Opcionales, pausadas y, en ausencia, rutinas nunca avisan.
  function avisos(datos, ctx) {
    var hoy = ctx.hoy;
    var ausente = enAusencia(ctx.ajustes && ctx.ajustes.ausencia, hoy);
    return visibles(datos && datos.Tareas, hoy, ausente)
      .filter(function (t) { return clasificar(t, hoy) === 'urgente'; })
      .map(function (t) {
        var plazo = textoPlazo(t.fecha, hoy);
        return {
          clave: 'tarea-urgente:' + t.id, gravedad: 3, titulo: t.titulo || 'Tarea urgente',
          texto: plazo ? plazo : 'Para el ' + NH.util.fechaTexto(t.fecha), ruta: '/agenda/tareas', accion: 'Ver', fecha: t.fecha
        };
      });
  }

  // ---------- rutinas sugeridas ----------

  // Rutinas domésticas genéricas, nunca datos de la familia. Frecuencia editable al activarlas.
  // `primeraEnDias` reparte las primeras fechas para que no caigan todas el mismo día.
  var RUTINAS = [
    ['Sacar el reciclaje', 1, 'semana', 'fija', 1],
    ['Cambiar las sábanas', 1, 'semana', 'completada', 2],
    ['Aspirar y fregar los suelos', 1, 'semana', 'completada', 3],
    ['Limpiar los baños', 1, 'semana', 'completada', 4],
    ['Lavar las toallas', 1, 'semana', 'completada', 5],
    ['Regar las plantas', 3, 'dia', 'completada', 1],
    ['Limpiar el frigorífico', 1, 'mes', 'completada', 6],
    ['Limpiar el horno y el microondas', 1, 'mes', 'completada', 7],
    ['Limpiar los cristales', 1, 'mes', 'completada', 8],
    ['Limpiar el tambor y el filtro de la lavadora', 1, 'mes', 'completada', 9]
  ];

  function slug(s) {
    return NH.util.normalizeText(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function rutinasSugeridas() {
    return RUTINAS.map(function (r) {
      return {
        id: 'rutina-' + slug(r[0]), sugerencia: true, titulo: r[0], area: 'hogar', prioridad: 'conveniente',
        repetir: { cada: r[1], unidad: r[2], desde: r[3] }, primeraEnDias: r[4]
      };
    });
  }

  // Campos de la tarea que se crea al activar una sugerencia (con `repetir` editado si se cambió la frecuencia).
  function tareaDesdeRutina(sugerida, hoy) {
    return {
      titulo: sugerida.titulo, area: sugerida.area || 'hogar', elementoId: '', responsable: 'ambos',
      prioridad: sugerida.prioridad || 'conveniente', fecha: NH.util.addDays(hoy, sugerida.primeraEnDias || 1),
      repetir: normalizarRepetir(sugerida.repetir), checklist: [], notas: '', estado: 'pendiente'
    };
  }

  return {
    UNIDADES: UNIDADES, AREAS: AREAS, MAX_HOY: MAX_HOY,
    normalizarRepetir: normalizarRepetir, esRutina: esRutina, leerChecklist: leerChecklist, sumarMeses: sumarMeses,
    siguienteFecha: siguienteFecha, completar: completar, saltar: saltar, clasificar: clasificar,
    estaPausada: estaPausada, enAusencia: enAusencia, paraHoy: paraHoy, agrupar: agrupar, textoPlazo: textoPlazo,
    etiquetaRepetir: etiquetaRepetir, avisos: avisos, rutinasSugeridas: rutinasSugeridas, tareaDesdeRutina: tareaDesdeRutina
  };
})();
