// F7a · Agenda sobre Google Calendar: eventos, conflictos, vistas y acciones agenda.*.
// Los eventos no se guardan en la hoja: viven en Google Calendar (persona, responsable y tipo van en
// propiedades privadas del evento y el color en colorId). Aquí solo hay lógica pura y las acciones,
// que hablan con Calendar a través de env.deps (calendarioListar, calendarioCrear, calendarioCambiar,
// calendarioBorrar y, opcional, calendarioOcupado).
//
// Evento normalizado: { id, titulo, inicio, fin, todoElDia, persona, responsable, tipo, lugar, notas,
//   enlaces[], documentoId, colorId }
//   - Con hora: inicio y fin son 'YYYY-MM-DDTHH:MM' en hora de Madrid.
//   - Todo el día: inicio y fin son 'YYYY-MM-DD' y fin es el último día incluido.
//   - persona: id de Personas o 'comun'. responsable: id de Personas o ''.
// Lo que viaja a las deps (formato crudo): el mismo evento con inicioMs y finMs (UTC, fin exclusivo si es de todo el día).
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.agenda = (function () {
  var TIPOS = ['cita', 'salud', 'bebe', 'familia', 'casa', 'trabajo', 'otro'];
  var COMUN = 'comun';
  var MAX_TITULO = 120;
  var MAX_LUGAR = 200;
  var MAX_NOTAS = 2000;
  var MAX_ENLACES = 5;
  var MAX_ENLACES_JSON = 900; // el valor de una propiedad privada de Calendar no admite mucho más
  var MAX_DIAS_EVENTO = 60;
  var MAX_DIAS_RANGO = 400;
  var DIA_MS = 86400000;
  var RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
  var RE_FECHA_HORA = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function esTexto(v) { return typeof v === 'string'; }

  // ---------------------------------------------------------------- fechas (hora de Madrid, sin Intl)

  function ultimoDomingoUtc(anio, mes) { // 01:00 UTC del último domingo del mes (0 = enero)
    var ultimo = new Date(Date.UTC(anio, mes + 1, 0));
    return Date.UTC(anio, mes, ultimo.getUTCDate() - ultimo.getUTCDay(), 1, 0);
  }

  /** Desfase de Madrid respecto a UTC en minutos (60 en invierno, 120 en verano) para un instante UTC. */
  function offsetMin(utcMs) {
    var anio = new Date(utcMs).getUTCFullYear();
    return (utcMs >= ultimoDomingoUtc(anio, 2) && utcMs < ultimoDomingoUtc(anio, 9)) ? 120 : 60;
  }

  function fechaValida(a, m, d) {
    if (m < 1 || m > 12 || d < 1) return false;
    var t = new Date(Date.UTC(a, m - 1, d));
    return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  }

  function esFecha(s) {
    var r = esTexto(s) && RE_FECHA.exec(s);
    return !!r && fechaValida(+r[1], +r[2], +r[3]);
  }

  function esFechaHora(s) {
    var r = esTexto(s) && RE_FECHA_HORA.exec(s);
    return !!r && fechaValida(+r[1], +r[2], +r[3]) && +r[4] < 24 && +r[5] < 60;
  }

  /** 'YYYY-MM-DD' o 'YYYY-MM-DDTHH:MM' (hora de Madrid) → milisegundos UTC. NaN si no es válida. */
  function localAMs(local) {
    var r = esTexto(local) && (RE_FECHA_HORA.exec(local) || RE_FECHA.exec(local));
    if (!r || !fechaValida(+r[1], +r[2], +r[3])) return NaN;
    var h = r[4] === undefined ? 0 : +r[4];
    var mi = r[5] === undefined ? 0 : +r[5];
    if (h > 23 || mi > 59) return NaN;
    var ingenuo = Date.UTC(+r[1], +r[2] - 1, +r[3], h, mi);
    var off = offsetMin(ingenuo - 3600000);
    var ms = ingenuo - off * 60000;
    var off2 = offsetMin(ms);
    if (off2 !== off) ms = ingenuo - off2 * 60000;
    return ms;
  }

  /** Milisegundos UTC → 'YYYY-MM-DDTHH:MM' en hora de Madrid. */
  function msALocal(ms) {
    var d = new Date(ms + offsetMin(ms) * 60000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) +
      'T' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  }

  function fechaDeMs(ms) { return msALocal(ms).slice(0, 10); }

  function fechaUtc(iso) { var p = RE_FECHA.exec(iso.slice(0, 10)); return Date.UTC(+p[1], +p[2] - 1, +p[3]); }
  function aIso(utc) { var d = new Date(utc); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }

  function sumarDias(fecha, n) { return aIso(fechaUtc(fecha) + n * DIA_MS); }
  function diasEntre(desde, hasta) { return Math.round((fechaUtc(hasta) - fechaUtc(desde)) / DIA_MS); }
  /** Lunes = 0 … domingo = 6. */
  function diaSemana(fecha) { return (new Date(fechaUtc(fecha)).getUTCDay() + 6) % 7; }
  function lunesDe(fecha) { return sumarDias(fecha, -diaSemana(fecha)); }

  function primeroDeMes(fecha) { return fecha.slice(0, 8) + '01'; }
  function ultimoDeMes(fecha) {
    var p = RE_FECHA.exec(fecha.slice(0, 10));
    return aIso(Date.UTC(+p[1], +p[2], 0));
  }

  /** Ventana que conviene pedir y guardar para ver [desde, hasta]: los meses completos y uno más a cada lado. */
  function ventana(desde, hasta) {
    var d = sumarDias(primeroDeMes(desde), -1);
    var h = sumarDias(ultimoDeMes(hasta), 1);
    return { desde: primeroDeMes(d), hasta: ultimoDeMes(h) };
  }

  // ---------------------------------------------------------------- normalización

  function leerJson(v, porDefecto) {
    if (typeof v !== 'string') return v === undefined || v === null ? porDefecto : v;
    try { return JSON.parse(v); } catch (e) { return porDefecto; }
  }

  function limpiaEnlaces(v) {
    var l = leerJson(v, []);
    if (!Array.isArray(l)) return [];
    var out = [];
    for (var i = 0; i < l.length; i++) if (esTexto(l[i]) && l[i].trim()) out.push(l[i].trim());
    return out;
  }

  /** Evento crudo de Calendar (ms) → evento normalizado. Tolera eventos creados a mano en Google Calendar. */
  function desdeDeps(raw) {
    var r = raw || {};
    var todo = r.todoElDia === true;
    var inicioMs = Number(r.inicioMs);
    var finMs = Number(r.finMs);
    var ev = {
      id: String(r.id || ''),
      titulo: esTexto(r.titulo) && r.titulo.trim() ? r.titulo : 'Sin título',
      inicio: '',
      fin: '',
      todoElDia: todo,
      persona: esTexto(r.persona) && r.persona ? r.persona : COMUN,
      responsable: esTexto(r.responsable) ? r.responsable : '',
      tipo: TIPOS.indexOf(r.tipo) >= 0 ? r.tipo : 'cita',
      lugar: esTexto(r.lugar) ? r.lugar : '',
      notas: esTexto(r.notas) ? r.notas : '',
      enlaces: limpiaEnlaces(r.enlaces),
      documentoId: esTexto(r.documentoId) ? r.documentoId : '',
      colorId: esTexto(r.colorId) ? r.colorId : ''
    };
    if (!isFinite(inicioMs)) return ev;
    if (!isFinite(finMs) || finMs < inicioMs) finMs = inicioMs;
    if (todo) {
      ev.inicio = fechaDeMs(inicioMs);
      var ultimo = fechaDeMs(Math.max(inicioMs, finMs - 1));
      ev.fin = ultimo < ev.inicio ? ev.inicio : ultimo;
    } else {
      ev.inicio = msALocal(inicioMs);
      ev.fin = msALocal(finMs);
    }
    return ev;
  }

  /** Evento normalizado → crudo para las deps (milisegundos; fin exclusivo en los de todo el día). */
  function paraDeps(ev) {
    var todo = ev.todoElDia === true;
    var out = {};
    for (var k in ev) if (Object.prototype.hasOwnProperty.call(ev, k)) out[k] = ev[k];
    out.inicioMs = localAMs(ev.inicio);
    out.finMs = todo ? localAMs(sumarDias(ev.fin.slice(0, 10), 1)) : localAMs(ev.fin);
    return out;
  }

  // ---------------------------------------------------------------- validación

  function personaValida(id, personas) {
    if (id === COMUN) return true;
    if (!Array.isArray(personas)) return true; // sin lista no se puede comprobar
    for (var i = 0; i < personas.length; i++) if (personas[i] && personas[i].id === id) return true;
    return false;
  }

  /**
   * Valida y normaliza lo que llega de un formulario. personas: filas de Personas (opcional).
   * Devuelve { ok, errores: { campo: mensaje }, evento }.
   */
  function validar(entrada, personas) {
    var e = entrada || {};
    var err = {};
    var todo = e.todoElDia === true;
    var ev = {
      id: esTexto(e.id) ? e.id : '',
      titulo: esTexto(e.titulo) ? e.titulo.trim() : '',
      inicio: esTexto(e.inicio) ? e.inicio.trim() : '',
      fin: esTexto(e.fin) ? e.fin.trim() : '',
      todoElDia: todo,
      persona: esTexto(e.persona) && e.persona ? e.persona : COMUN,
      responsable: esTexto(e.responsable) ? e.responsable : '',
      tipo: esTexto(e.tipo) && e.tipo ? e.tipo : 'cita',
      lugar: esTexto(e.lugar) ? e.lugar.trim() : '',
      notas: esTexto(e.notas) ? e.notas.trim() : '',
      enlaces: limpiaEnlaces(e.enlaces),
      documentoId: esTexto(e.documentoId) ? e.documentoId : '',
      colorId: e.colorId === undefined || e.colorId === null ? '' : String(e.colorId)
    };

    if (!ev.titulo) err.titulo = 'Escribe un título.';
    else if (ev.titulo.length > MAX_TITULO) err.titulo = 'El título es demasiado largo (máximo ' + MAX_TITULO + ' caracteres).';
    if (ev.lugar.length > MAX_LUGAR) err.lugar = 'La dirección es demasiado larga (máximo ' + MAX_LUGAR + ' caracteres).';
    if (ev.notas.length > MAX_NOTAS) err.notas = 'Las notas son demasiado largas (máximo ' + MAX_NOTAS + ' caracteres).';
    if (!personaValida(ev.persona, personas)) err.persona = 'La persona no existe.';
    if (ev.responsable && !personaValida(ev.responsable, personas)) err.responsable = 'El responsable no existe.';
    if (ev.responsable === COMUN) err.responsable = 'El responsable ha de ser una persona.';
    if (TIPOS.indexOf(ev.tipo) < 0) err.tipo = 'El tipo de evento no es válido.';
    if (ev.colorId !== '' && !/^([1-9]|1[01])$/.test(ev.colorId)) err.colorId = 'El color no es válido.';
    if (ev.documentoId.length > 80) err.documentoId = 'El documento no es válido.';

    if (e.enlaces !== undefined && e.enlaces !== null && !Array.isArray(leerJson(e.enlaces, null))) {
      err.enlaces = 'Los enlaces no son válidos.';
    } else if (ev.enlaces.length > MAX_ENLACES) {
      err.enlaces = 'Como máximo ' + MAX_ENLACES + ' enlaces.';
    } else {
      for (var i = 0; i < ev.enlaces.length; i++) {
        if (!/^https?:\/\/[^\s]+$/i.test(ev.enlaces[i])) { err.enlaces = 'Los enlaces deben empezar por http:// o https://.'; break; }
      }
      if (!err.enlaces && JSON.stringify(ev.enlaces).length > MAX_ENLACES_JSON) err.enlaces = 'Los enlaces son demasiado largos en total.';
    }

    // Fechas
    if (todo) {
      ev.inicio = ev.inicio.slice(0, 10);
      ev.fin = (ev.fin || ev.inicio).slice(0, 10);
      if (!esFecha(ev.inicio)) err.inicio = 'La fecha de inicio no es válida.';
      else if (!esFecha(ev.fin)) err.fin = 'La fecha de fin no es válida.';
      else if (ev.fin < ev.inicio) err.fin = 'El fin no puede ser anterior al inicio.';
      else if (diasEntre(ev.inicio, ev.fin) >= MAX_DIAS_EVENTO) err.fin = 'El evento no puede durar más de ' + MAX_DIAS_EVENTO + ' días.';
    } else {
      if (!esFechaHora(ev.inicio)) err.inicio = 'El inicio necesita fecha y hora.';
      else {
        if (!ev.fin) ev.fin = msALocal(localAMs(ev.inicio) + 3600000);
        if (!esFechaHora(ev.fin)) err.fin = 'El fin necesita fecha y hora.';
        else if (localAMs(ev.fin) <= localAMs(ev.inicio)) err.fin = 'El fin ha de ser posterior al inicio.';
        else if (localAMs(ev.fin) - localAMs(ev.inicio) > MAX_DIAS_EVENTO * DIA_MS) err.fin = 'El evento no puede durar más de ' + MAX_DIAS_EVENTO + ' días.';
      }
    }
    var ok = Object.keys(err).length === 0;
    return { ok: ok, errores: err, evento: ev };
  }

  // ---------------------------------------------------------------- vistas

  /** Primer y último día (local) que toca un evento. Un fin exactamente a las 00:00 no cuenta como día nuevo. */
  function diasDe(ev) {
    var primero = ev.inicio.slice(0, 10);
    var ultimo = ev.fin.slice(0, 10);
    if (!ev.todoElDia && ev.fin.slice(11) === '00:00' && ultimo > primero) ultimo = sumarDias(ultimo, -1);
    if (ultimo < primero) ultimo = primero;
    return { primero: primero, ultimo: ultimo };
  }

  function orden(a, b) {
    if (a.todoElDia !== b.todoElDia) return a.todoElDia ? -1 : 1;
    if (a.inicio !== b.inicio) return a.inicio < b.inicio ? -1 : 1;
    return a.titulo < b.titulo ? -1 : (a.titulo > b.titulo ? 1 : 0);
  }

  /** Eventos que tocan el día, los de todo el día primero y luego por hora. */
  function delDia(eventos, fecha) {
    var out = [];
    (eventos || []).forEach(function (ev) {
      var d = diasDe(ev);
      if (d.primero <= fecha && fecha <= d.ultimo) out.push(ev);
    });
    return out.sort(orden);
  }

  function agrupar(eventos, desde, hasta) {
    var porDia = {};
    (eventos || []).forEach(function (ev) {
      var d = diasDe(ev);
      var i = d.primero < desde ? desde : d.primero;
      var fin = d.ultimo > hasta ? hasta : d.ultimo;
      for (var f = i; f <= fin; f = sumarDias(f, 1)) (porDia[f] = porDia[f] || []).push(ev);
    });
    Object.keys(porDia).forEach(function (f) { porDia[f].sort(orden); });
    return porDia;
  }

  /** Semana de lunes a domingo que contiene `fecha`: { desde, hasta, dias: [{ fecha, eventos }] }. */
  function semana(eventos, fecha) {
    var desde = lunesDe(fecha);
    var hasta = sumarDias(desde, 6);
    var porDia = agrupar(eventos, desde, hasta);
    var dias = [];
    for (var i = 0; i < 7; i++) { var f = sumarDias(desde, i); dias.push({ fecha: f, eventos: porDia[f] || [] }); }
    return { desde: desde, hasta: hasta, dias: dias };
  }

  /** Mes de `fecha` en semanas completas: { mes, desde, hasta, semanas: [[{ fecha, delMes, eventos, total }]] }. */
  function mes(eventos, fecha) {
    var primero = primeroDeMes(fecha);
    var desde = lunesDe(primero);
    var hasta = sumarDias(lunesDe(ultimoDeMes(fecha)), 6);
    var porDia = agrupar(eventos, desde, hasta);
    var semanas = [];
    for (var f = desde; f <= hasta; f = sumarDias(f, 7)) {
      var fila = [];
      for (var i = 0; i < 7; i++) {
        var d = sumarDias(f, i);
        var lista = porDia[d] || [];
        fila.push({ fecha: d, delMes: d.slice(0, 7) === fecha.slice(0, 7), eventos: lista, total: lista.length });
      }
      semanas.push(fila);
    }
    return { mes: fecha.slice(0, 7), desde: desde, hasta: hasta, semanas: semanas };
  }

  /** Días de [desde, hasta] con eventos, en orden: [{ fecha, eventos }]. Un evento de varios días sale solo
   *  en el primero del tramo, para que unas vacaciones no llenen la lista de próximos. */
  function proximos(eventos, desde, hasta) {
    var porDia = {};
    (eventos || []).forEach(function (ev) {
      var d = diasDe(ev);
      if (d.ultimo < desde || d.primero > hasta) return;
      var f = d.primero < desde ? desde : d.primero;
      (porDia[f] = porDia[f] || []).push(ev);
    });
    return Object.keys(porDia).sort().map(function (f) { return { fecha: f, eventos: porDia[f].sort(orden) }; });
  }

  /** Rango (días) que cubre cada vista alrededor de `fecha`. */
  function rangoVista(vista, fecha) {
    if (vista === 'semana') { var s = lunesDe(fecha); return { desde: s, hasta: sumarDias(s, 6) }; }
    if (vista === 'mes') { var m = mes([], fecha); return { desde: m.desde, hasta: m.hasta }; }
    return { desde: fecha, hasta: fecha };
  }

  // ---------------------------------------------------------------- conflictos

  function tramo(ev) { return { ini: localAMs(ev.inicio), fin: localAMs(ev.fin) }; }

  /**
   * Solapes entre eventos con hora de la misma persona y con lo «ocupado» de calendarios personales.
   * Los de todo el día no cuentan (cumpleaños, festivos). Tocarse en el borde no es solapar.
   * ocupados: [{ inicio, fin, persona? }] (hora de Madrid, sin detalles). Una franja sin persona afecta a todas.
   * Devuelve [{ tipo: 'evento', ids: [a, b], persona, desde, hasta } | { tipo: 'ocupado', ids: [a], persona, desde, hasta }].
   */
  function conflictos(eventos, ocupados) {
    var con = [];
    (eventos || []).forEach(function (ev) {
      if (ev && !ev.todoElDia) {
        var t = tramo(ev);
        if (isFinite(t.ini) && isFinite(t.fin)) con.push({ ev: ev, ini: t.ini, fin: t.fin });
      }
    });
    con.sort(function (a, b) { return a.ini - b.ini; });
    var out = [];
    for (var i = 0; i < con.length; i++) {
      for (var j = i + 1; j < con.length; j++) {
        if (con[j].ini >= con[i].fin) break; // ordenados por inicio: los siguientes empiezan aún más tarde
        if (con[i].ev.persona !== con[j].ev.persona) continue;
        var a = Math.max(con[i].ini, con[j].ini);
        var b = Math.min(con[i].fin, con[j].fin);
        out.push({ tipo: 'evento', ids: [con[i].ev.id, con[j].ev.id], persona: con[i].ev.persona, desde: msALocal(a), hasta: msALocal(b) });
      }
    }
    (ocupados || []).forEach(function (o) {
      var oi = localAMs(o && o.inicio);
      var of = localAMs(o && o.fin);
      if (!isFinite(oi) || !isFinite(of)) return;
      con.forEach(function (c) {
        if (o.persona && o.persona !== c.ev.persona) return;
        if (c.ini < of && oi < c.fin) {
          out.push({ tipo: 'ocupado', ids: [c.ev.id], persona: c.ev.persona, desde: msALocal(Math.max(c.ini, oi)), hasta: msALocal(Math.min(c.fin, of)) });
        }
      });
    });
    return out;
  }

  /** Ids de los eventos implicados en algún conflicto, como { id: true }. */
  function idsEnConflicto(lista) {
    var m = {};
    (lista || []).forEach(function (c) { c.ids.forEach(function (id) { m[id] = true; }); });
    return m;
  }

  // ---------------------------------------------------------------- acciones de servidor

  function listaPersonas(store) {
    return store.readAll('Personas').map(function (f) { return NH.schema.coerce('Personas', f); })
      .filter(function (f) { return !f.borrado; });
  }

  function caido(e) {
    if (e && e.name === 'AppError' && e.code) return e;
    if (typeof console !== 'undefined') console.error(e);
    return new NH.util.AppError('calendar_no_responde', 'Google Calendar no responde. Inténtalo de nuevo en unos minutos.');
  }

  function dep(env, nombre) {
    var f = env && env.deps && env.deps[nombre];
    if (typeof f !== 'function') throw new NH.util.AppError('calendar_no_disponible', 'Google Calendar no está disponible. Falta configurarlo (paso «configurar» del script).');
    return f;
  }

  function leerFecha(v, campo) {
    if (!esFecha(v)) throw new NH.util.AppError('datos_invalidos', 'La fecha «' + campo + '» no es válida (AAAA-MM-DD).');
    return v;
  }

  function ocupadosEnRango(env, desdeMs, hastaMs) {
    if (!env.deps || typeof env.deps.calendarioOcupado !== 'function') return { lista: [], disponible: false };
    try {
      var crudo = env.deps.calendarioOcupado(desdeMs, hastaMs) || [];
      var lista = [];
      crudo.forEach(function (o) {
        var ini = Number(o && o.inicioMs);
        var fin = Number(o && o.finMs);
        if (isFinite(ini) && isFinite(fin) && fin > ini) lista.push({ inicio: msALocal(ini), fin: msALocal(fin) });
      });
      return { lista: lista, disponible: true };
    } catch (e) {
      if (typeof console !== 'undefined') console.error(e);
      return { lista: [], disponible: false }; // lo ocupado es un extra: sin él se sigue con lo familiar
    }
  }

  function listar(env, payload) {
    var desde = leerFecha(payload.desde, 'desde');
    var hasta = leerFecha(payload.hasta, 'hasta');
    if (hasta < desde) throw new NH.util.AppError('datos_invalidos', 'El fin del rango es anterior al inicio.');
    if (diasEntre(desde, hasta) > MAX_DIAS_RANGO) throw new NH.util.AppError('datos_invalidos', 'El rango es demasiado largo.');
    var f = dep(env, 'calendarioListar');
    var desdeMs = localAMs(desde);
    var hastaMs = localAMs(sumarDias(hasta, 1));
    var crudos;
    try { crudos = f(desdeMs, hastaMs) || []; } catch (e) { throw caido(e); }
    var eventos = crudos.map(desdeDeps).filter(function (ev) { return ev.id && ev.inicio; }).sort(orden);
    var oc = ocupadosEnRango(env, desdeMs, hastaMs);
    return { desde: desde, hasta: hasta, eventos: eventos, ocupados: oc.lista, ocupadoDisponible: oc.disponible,
      generado: new Date(env.deps.nowMs()).toISOString() };
  }

  function entradaDe(payload) {
    var p = payload || {};
    return (p.evento && typeof p.evento === 'object') ? p.evento : p;
  }

  function comprobar(env, payload, id) {
    var entrada = entradaDe(payload);
    var r = validar(id ? Object.assign({}, entrada, { id: id }) : entrada, listaPersonas(env.store));
    if (!r.ok) {
      var primero = Object.keys(r.errores)[0];
      var e = new NH.util.AppError('datos_invalidos', r.errores[primero]);
      e.errores = r.errores;
      throw e;
    }
    return r.evento;
  }

  // Conflictos del evento guardado con lo que ya hay ese día (y lo ocupado), para avisar al guardar.
  function conflictosDe(env, ev) {
    if (ev.todoElDia) return [];
    try {
      var d = diasDe(ev);
      var desdeMs = localAMs(d.primero);
      var hastaMs = localAMs(sumarDias(d.ultimo, 1));
      var vecinos = (env.deps.calendarioListar(desdeMs, hastaMs) || []).map(desdeDeps);
      var oc = ocupadosEnRango(env, desdeMs, hastaMs);
      return conflictos(vecinos, oc.lista).filter(function (c) { return c.ids.indexOf(ev.id) >= 0; });
    } catch (e) {
      if (typeof console !== 'undefined') console.error(e);
      return [];
    }
  }

  function crear(env, payload) {
    var ev = comprobar(env, payload, '');
    var f = dep(env, 'calendarioCrear');
    var creado;
    try { creado = f(paraDeps(ev)); } catch (e) { throw caido(e); }
    var res = desdeDeps(creado && typeof creado === 'object' ? creado : Object.assign(paraDeps(ev), { id: String(creado || '') }));
    return { evento: res, conflictos: conflictosDe(env, res) };
  }

  function cambiar(env, payload) {
    var id = String((payload && payload.id) || (entradaDe(payload) && entradaDe(payload).id) || '');
    if (!id) throw new NH.util.AppError('datos_invalidos', 'Falta indicar qué evento cambiar.');
    var ev = comprobar(env, payload, id);
    var f = dep(env, 'calendarioCambiar');
    var cambiado;
    try { cambiado = f(id, paraDeps(ev)); } catch (e) { throw caido(e); }
    if (cambiado === null) throw new NH.util.AppError('no_encontrado', 'Ese evento ya no existe en el calendario.');
    var res = desdeDeps(cambiado && typeof cambiado === 'object' ? cambiado : paraDeps(ev));
    return { evento: res, conflictos: conflictosDe(env, res) };
  }

  function borrar(env, payload) {
    var id = String((payload && payload.id) || '');
    if (!id) throw new NH.util.AppError('datos_invalidos', 'Falta indicar qué evento borrar.');
    var f = dep(env, 'calendarioBorrar');
    try { f(id); } catch (e) { throw caido(e); }
    return { id: id };
  }

  NH.acciones = NH.acciones || {};
  NH.acciones['agenda.listar'] = { fn: function (env, who, payload) { return listar(env, payload || {}); } };
  NH.acciones['agenda.crear'] = { fn: function (env, who, payload) { return crear(env, payload || {}); } };
  NH.acciones['agenda.cambiar'] = { fn: function (env, who, payload) { return cambiar(env, payload || {}); } };
  NH.acciones['agenda.borrar'] = { fn: function (env, who, payload) { return borrar(env, payload || {}); } };

  return {
    TIPOS: TIPOS, COMUN: COMUN,
    localAMs: localAMs, msALocal: msALocal, esFecha: esFecha, esFechaHora: esFechaHora,
    sumarDias: sumarDias, diasEntre: diasEntre, diaSemana: diaSemana, lunesDe: lunesDe,
    primeroDeMes: primeroDeMes, ultimoDeMes: ultimoDeMes, ventana: ventana,
    desdeDeps: desdeDeps, paraDeps: paraDeps, validar: validar,
    diasDe: diasDe, delDia: delDia, semana: semana, mes: mes, proximos: proximos, rangoVista: rangoVista,
    conflictos: conflictos, idsEnConflicto: idsEnConflicto
  };
})();
