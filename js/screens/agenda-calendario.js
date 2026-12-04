// Agenda · pestaña Calendario: eventos de Google Calendar en vistas de día, semana y mes, con conflictos,
// tareas con fecha y paquetes que llegan (solo lectura) y alta o edición en una hoja.
import { html, useEffect, useMemo, useRef, useState } from '../vendor/standalone.module.js';
import { Boton, Chip } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Cargando, ErrorEstado, Vacio } from '../ui/states.js';
import { useTabla } from '../store.js';
import { navegar } from '../router.js';
import { fechaLarga, hoyMadrid, relativo } from '../lib/dates.js';
import { useAgenda } from './agenda-datos.js';
import { EventoHoja } from './agenda-evento.js';

const agenda = () => globalThis.NH.agenda;
const DIAS_CORTOS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const DIAS_INICIAL = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
// El mes va primero: es lo que se abre, con el día elegido y lo que viene debajo.
const VISTAS = [['mes', 'Mes'], ['semana', 'Semana'], ['dia', 'Día']];
const DIAS_PROXIMOS = 30; // cuánto mira «Próximos días» desde el día elegido
const MAX_DIAS_PROXIMOS = 8; // y cuántos días con algo enseña como mucho
// Una tarea con fecha deja de ser pendiente en estos estados (el módulo de tareas decide los suyos).
// Estados de Tareas (core/80-tareas.js): 'pendiente' (o vacío) | 'hecha'. La pausa va en pausadaHasta.
const TAREA_CERRADA = ['hecha'];
const COMUN_TAREA = ['', 'ambos', 'comun'];

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dia = (iso) => Number(iso.slice(8, 10));
const hora = (local) => local.slice(11, 16);

const MES_ANIO = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const mesAnio = (iso) => cap(MES_ANIO.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`)));
const MES_CORTO = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'UTC' });
const diaMes = (iso) => `${dia(iso)} ${MES_CORTO.format(new Date(`${iso}T00:00:00Z`)).replace('.', '')}`;

function tituloPeriodo(vista, fecha, hoyIso) {
  if (vista === 'mes') return mesAnio(fecha);
  if (vista === 'semana') {
    const r = agenda().rangoVista('semana', fecha);
    return `${diaMes(r.desde)} al ${diaMes(r.hasta)}`;
  }
  return cap(fechaLarga(fecha)) + (fecha === hoyIso ? ', hoy' : '');
}

/** Texto de la hora de un evento dentro del día `fecha`: «09:30 a 10:00» o «Todo el día». */
function horaEnDia(ev, fecha) {
  if (ev.todoElDia) return { principal: 'Todo el día', secundaria: '' };
  const ini = ev.inicio.slice(0, 10) < fecha ? '00:00' : hora(ev.inicio);
  const fin = ev.fin.slice(0, 10) > fecha ? '24:00' : hora(ev.fin);
  return { principal: ini, secundaria: fin };
}

function textoConflicto(c, porId, evId) {
  if (c.tipo === 'ocupado') return 'Coincide con tiempo ocupado en otro calendario';
  const otro = porId.get(c.ids[0] === evId ? c.ids[1] : c.ids[0]);
  return otro ? `Coincide con «${otro.titulo}»` : 'Coincide con otro evento';
}

function FilaEvento({ ev, fecha, nombres, choques, porId, onAbrir }) {
  const h = horaEnDia(ev, fecha);
  const meta = [nombres.get(ev.persona) || 'Común', ev.lugar].filter(Boolean).join(', ');
  return html`<li><button type="button" class=${'fila fila--boton agenda-fila' + (choques.length ? ' agenda-fila--choque' : '')} onClick=${() => onAbrir(ev)}>
    <span class="agenda-fila__hora num">
      <span>${h.principal}</span>${h.secundaria && html`<span class="agenda-fila__fin">${h.secundaria}</span>`}
    </span>
    <span class="fila__principal">
      <span class="fila__titulo">${ev.titulo}</span>
      <span class="fila__meta">${meta}</span>
      ${choques.map((c) => html`<span class="agenda-fila__choque"><${Icono} nombre="alerta" tam=${14} />${textoConflicto(c, porId, ev.id)}</span>`)}
    </span>
  </button></li>`;
}

function FilaTarea({ tarea, nombres }) {
  const quien = tarea.responsable ? nombres.get(tarea.responsable) : '';
  return html`<li><a class="fila agenda-fila agenda-fila--tarea" href="#/agenda/tareas">
    <span class="agenda-fila__hora"><${Icono} nombre="tarea" tam=${20} /></span>
    <span class="fila__principal">
      <span class="fila__titulo">${tarea.titulo}</span>
      <span class="fila__meta">${quien ? `Tarea de ${quien}` : 'Tarea'}</span>
    </span>
  </a></li>`;
}

// Un paquete que llega ese día: como un evento de todo el día, pero de solo lectura; lleva a sus pedidos.
function FilaPaquete({ pedido }) {
  return html`<li><a class="fila agenda-fila agenda-fila--tarea" href="#/paquetes">
    <span class="agenda-fila__hora"><${Icono} nombre="paquete" tam=${20} /></span>
    <span class="fila__principal">
      <span class="fila__titulo">${globalThis.NH.pedidos.titulo(pedido)}</span>
      <span class="fila__meta">${pedido.transportista ? `Llega el paquete, con ${pedido.transportista}` : 'Llega el paquete'}</span>
    </span>
  </a></li>`;
}

function ListaDia({ fecha, eventos, tareas, paquetes = [], nombres, conflictosPorId, porId, onAbrir }) {
  return html`<ul class="filas">
    ${eventos.map((ev) => html`<${FilaEvento} key=${ev.id} ev=${ev} fecha=${fecha} nombres=${nombres}
      choques=${conflictosPorId.get(ev.id) || []} porId=${porId} onAbrir=${onAbrir} />`)}
    ${paquetes.map((p) => html`<${FilaPaquete} key=${p.id} pedido=${p} />`)}
    ${tareas.map((t) => html`<${FilaTarea} key=${t.id} tarea=${t} nombres=${nombres} />`)}
  </ul>`;
}

function VistaDia({ fecha, eventos, tareas, paquetes, ...resto }) {
  const delDia = agenda().delDia(eventos, fecha);
  const tareasDia = tareas.get(fecha) || [];
  const paquetesDia = paquetes.get(fecha) || [];
  if (delDia.length + tareasDia.length + paquetesDia.length === 0) {
    return html`<${Vacio} titulo="No hay nada este día"
      texto="Los eventos del calendario familiar, las tareas con fecha y los paquetes que llegan aparecerán aquí."
      accion=${html`<${Boton} icono="plus" onClick=${resto.onNuevo}>Añadir un evento<//>`} />`;
  }
  return html`<${ListaDia} fecha=${fecha} eventos=${delDia} tareas=${tareasDia} paquetes=${paquetesDia} ...${resto} />`;
}

function VistaSemana({ fecha, eventos, tareas, paquetes, hoyIso, ...resto }) {
  const s = agenda().semana(eventos, fecha);
  return html`<div class="agenda-semana">
    ${s.dias.map((d, i) => {
      const tareasDia = tareas.get(d.fecha) || [];
      const paquetesDia = paquetes.get(d.fecha) || [];
      return html`<section class=${'agenda-semana__dia' + (d.fecha === hoyIso ? ' agenda-semana__dia--hoy' : '')} aria-labelledby=${'sem-' + d.fecha}>
        <h3 id=${'sem-' + d.fecha} class="agenda-semana__titulo">
          <button type="button" class="agenda-semana__ir" onClick=${() => resto.onIrADia(d.fecha)}
            aria-label=${`Ver el día: ${cap(fechaLarga(d.fecha))}`}>
            <span>${DIAS_CORTOS[i]}</span><span class="num agenda-semana__num">${dia(d.fecha)}</span>
          </button>
        </h3>
        ${d.eventos.length + tareasDia.length + paquetesDia.length === 0
          ? html`<p class="texto-2 agenda-semana__libre">Libre</p>`
          : html`<${ListaDia} fecha=${d.fecha} eventos=${d.eventos} tareas=${tareasDia} paquetes=${paquetesDia} ...${resto} />`}
      </section>`;
    })}
  </div>`;
}

function VistaMes({ fecha, eventos, tareas, paquetes, hoyIso, conflictosPorId, onElegir }) {
  const m = agenda().mes(eventos, fecha);
  return html`<table class="agenda-mes" aria-label=${mesAnio(fecha)}>
    <thead><tr>${DIAS_INICIAL.map((l, i) => html`<th scope="col" abbr=${DIAS_CORTOS[i]}>${l}</th>`)}</tr></thead>
    <tbody>
      ${m.semanas.map((sem) => html`<tr>${sem.map((d) => {
        const nTareas = (tareas.get(d.fecha) || []).length;
        const nPaquetes = (paquetes.get(d.fecha) || []).length;
        const choque = d.eventos.some((e) => conflictosPorId.has(e.id));
        const resumen = [d.total || !(nTareas || nPaquetes) ? `${d.total} ${d.total === 1 ? 'evento' : 'eventos'}` : '', nTareas ? `${nTareas} ${nTareas === 1 ? 'tarea' : 'tareas'}` : '',
          nPaquetes ? `${nPaquetes} ${nPaquetes === 1 ? 'paquete' : 'paquetes'}` : '', choque ? 'con conflicto' : '']
          .filter(Boolean).join(', ');
        return html`<td>
          <button type="button" class=${'agenda-mes__dia' + (d.delMes ? '' : ' agenda-mes__dia--fuera') + (d.fecha === hoyIso ? ' agenda-mes__dia--hoy' : '') + (d.fecha === fecha ? ' agenda-mes__dia--elegido' : '')}
            aria-label=${`${cap(fechaLarga(d.fecha))}: ${resumen}`} aria-current=${d.fecha === hoyIso ? 'date' : null}
            aria-pressed=${d.fecha === fecha ? 'true' : 'false'} onClick=${() => onElegir(d.fecha)}>
            <span class="num">${dia(d.fecha)}</span>
            <span class="agenda-mes__marcas" aria-hidden="true">
              ${Array.from({ length: Math.min(3, d.total) }, () => html`<i class="agenda-mes__punto"></i>`)}
              ${nPaquetes > 0 && html`<i class="agenda-mes__punto agenda-mes__punto--paquete"></i>`}
              ${nTareas > 0 && html`<i class="agenda-mes__punto agenda-mes__punto--tarea"></i>`}
              ${choque && html`<${Icono} nombre="alerta" tam=${12} />`}
            </span>
          </button>
        </td>`;
      })}</tr>`)}
    </tbody>
  </table>`;
}

const tituloDia = (f, hoyIso) => {
  const largo = fechaLarga(f);
  if (f === hoyIso) return `Hoy, ${largo}`;
  if (f === agenda().sumarDias(hoyIso, 1)) return `Mañana, ${largo}`;
  return cap(largo);
};

/** Bajo el mes: lo del día elegido y, después, los próximos días que tienen algo. */
function DiaYProximos({ fecha, eventos, tareas, paquetes, hoyIso, onNuevo, ...resto }) {
  const delDia = agenda().delDia(eventos, fecha);
  const tareasDia = tareas.get(fecha) || [];
  const paquetesDia = paquetes.get(fecha) || [];
  const vacio = delDia.length + tareasDia.length + paquetesDia.length === 0;

  const desde = agenda().sumarDias(fecha, 1);
  const hasta = agenda().sumarDias(fecha, DIAS_PROXIMOS);
  const porDia = new Map(agenda().proximos(eventos, desde, hasta).map((d) => [d.fecha, d.eventos]));
  for (const m of [tareas, paquetes]) for (const f of m.keys()) if (f >= desde && f <= hasta && !porDia.has(f)) porDia.set(f, []);
  const dias = [...porDia.keys()].sort().slice(0, MAX_DIAS_PROXIMOS);

  return html`<section class="agenda-elegido" id="agenda-elegido" aria-labelledby="agenda-elegido-titulo">
      <h3 id="agenda-elegido-titulo" class="agenda-seccion">${tituloDia(fecha, hoyIso)}</h3>
      ${vacio
        ? html`<div class="agenda-elegido__vacio"><p class="texto-2">Nada este día.</p>
            <${Boton} tipo="texto" icono="plus" onClick=${onNuevo}>Añadir un evento<//></div>`
        : html`<${ListaDia} fecha=${fecha} eventos=${delDia} tareas=${tareasDia} paquetes=${paquetesDia} ...${resto} />`}
    </section>
    <section class="agenda-proximos" aria-labelledby="agenda-proximos-titulo">
      <h3 id="agenda-proximos-titulo" class="agenda-seccion">Próximos días</h3>
      ${dias.length === 0
        ? html`<p class="texto-2">Nada más en los ${DIAS_PROXIMOS} días siguientes.</p>`
        : dias.map((f) => html`<section class="agenda-proximos__dia" key=${f} aria-labelledby=${'prox-' + f}>
            <h4 id=${'prox-' + f} class="agenda-proximos__titulo">
              <button type="button" class="agenda-proximos__ir" onClick=${() => resto.onElegir(f)}>${tituloDia(f, hoyIso)}</button>
            </h4>
            <${ListaDia} fecha=${f} eventos=${porDia.get(f)} tareas=${tareas.get(f) || []} paquetes=${paquetes.get(f) || []} ...${resto} />
          </section>`)}
    </section>`;
}

export function Calendario({ query }) {
  const hoyIso = hoyMadrid();
  const personas = useTabla('Personas');
  const tareas = useTabla('Tareas');
  const pedidos = useTabla('Pedidos');
  const [vista, setVista] = useState('mes');
  const [fecha, setFecha] = useState(hoyIso);
  const [persona, setPersona] = useState('todos');
  const [hoja, setHoja] = useState({ abierta: false, evento: null, fecha: hoyIso });
  const [aviso, setAviso] = useState('');

  // En el mes también hacen falta los próximos días, que pueden pasar del final de la cuadrícula.
  const rango = useMemo(() => {
    const r = agenda().rangoVista(vista, fecha);
    if (vista !== 'mes') return r;
    const finProximos = agenda().sumarDias(fecha, DIAS_PROXIMOS);
    return { desde: r.desde, hasta: finProximos > r.hasta ? finProximos : r.hasta };
  }, [vista, fecha]);
  const datos = useAgenda(rango);

  const nombres = useMemo(() => new Map([['comun', 'Común'], ...personas.map((p) => [p.id, p.nombre])]), [personas]);
  const porId = useMemo(() => new Map(datos.eventos.map((e) => [e.id, e])), [datos.eventos]);
  const conflictos = useMemo(() => agenda().conflictos(datos.eventos, datos.ocupados), [datos.eventos, datos.ocupados]);
  const conflictosPorId = useMemo(() => {
    const m = new Map();
    for (const c of conflictos) for (const id of c.ids) m.set(id, [...(m.get(id) || []), c]);
    return m;
  }, [conflictos]);

  const visibles = useMemo(() => datos.eventos.filter((e) => persona === 'todos' || e.persona === persona), [datos.eventos, persona]);
  const tareasPorDia = useMemo(() => {
    const m = new Map();
    for (const t of tareas) {
      if (!t.fecha || TAREA_CERRADA.includes(String(t.estado || '').toLowerCase())) continue;
      if (t.pausadaHasta && t.pausadaHasta >= t.fecha) continue;
      const comun = COMUN_TAREA.includes(String(t.responsable || ''));
      if (persona !== 'todos' && !comun && t.responsable !== persona) continue;
      if (persona === 'comun' && !comun) continue;
      m.set(t.fecha, [...(m.get(t.fecha) || []), t]);
    }
    return m;
  }, [tareas, persona]);
  // Los paquetes son de casa: se ven con «Todos» y «Común», y con una persona si los pidió ella.
  const paquetesPorDia = useMemo(() => {
    const m = new Map();
    for (const [f, ps] of Object.entries(globalThis.NH.pedidos.entregasPorDia(pedidos, hoyIso))) {
      const vistos = ps.filter((p) => persona === 'todos' || COMUN_TAREA.includes(String(p.quien || '')) || p.quien === persona);
      if (vistos.length) m.set(f, vistos);
    }
    return m;
  }, [pedidos, persona, hoyIso]);

  const abrirNuevo = (f) => setHoja({ abierta: true, evento: null, fecha: f || fecha });
  const nuevo = query && query.get('nuevo');
  useEffect(() => {
    if (!nuevo) return;
    abrirNuevo(hoyIso);
    navegar('/agenda', { reemplazar: true });
  }, [nuevo]);

  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(''), 8000);
    return () => clearTimeout(t);
  }, [aviso]);

  const mover = (sentido) => {
    if (vista === 'dia') setFecha(agenda().sumarDias(fecha, sentido));
    else if (vista === 'semana') setFecha(agenda().sumarDias(fecha, 7 * sentido));
    else {
      const nuevoMes = agenda().primeroDeMes(agenda().sumarDias(agenda().primeroDeMes(fecha), sentido > 0 ? 32 : -1));
      setFecha(nuevoMes.slice(0, 7) === hoyIso.slice(0, 7) ? hoyIso : nuevoMes);
    }
  };
  const enHoy = rango.desde <= hoyIso && hoyIso <= rango.hasta;
  const irADia = (f) => { setFecha(f); setVista('dia'); };
  // Al tocar un día del mes, su lista (debajo de la cuadrícula) se trae a la vista.
  const traerElegido = useRef(false);
  const elegir = (f) => { traerElegido.current = true; setFecha(f); };
  useEffect(() => {
    if (!traerElegido.current) return;
    traerElegido.current = false;
    const el = document.getElementById('agenda-elegido');
    const quieto = globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (el) el.scrollIntoView({ block: 'nearest', behavior: quieto ? 'auto' : 'smooth' });
  }, [fecha]);

  const alGuardar = ({ evento, conflictos: cs, borrado }) => {
    setHoja({ abierta: false, evento: null, fecha });
    if (borrado) { setAviso('Evento borrado.'); return; }
    setFecha(evento.inicio.slice(0, 10));
    const base = 'Evento guardado.';
    setAviso(cs.length ? `${base} Ojo: ${cs[0].tipo === 'ocupado' ? 'coincide con tiempo ocupado en otro calendario' : 'coincide con otro evento de la misma persona'}.` : base);
  };

  let contenido;
  if (datos.listo) {
    const comun = { eventos: visibles, tareas: tareasPorDia, paquetes: paquetesPorDia, nombres, conflictosPorId, porId, hoyIso,
      onAbrir: (ev) => setHoja({ abierta: true, evento: ev, fecha }), onNuevo: () => abrirNuevo(fecha), onIrADia: irADia, onElegir: elegir };
    contenido = vista === 'dia' ? html`<${VistaDia} fecha=${fecha} ...${comun} />`
      : vista === 'semana' ? html`<${VistaSemana} fecha=${fecha} ...${comun} />`
      : html`<${VistaMes} fecha=${fecha} ...${comun} /><${DiaYProximos} fecha=${fecha} ...${comun} />`;
  } else if (datos.cargando) {
    contenido = html`<${Cargando} filas=${4} etiqueta="Cargando la agenda" />`;
  } else {
    const red = datos.error && datos.error.red;
    contenido = html`<${ErrorEstado} titulo="No se ha podido cargar la agenda"
      texto=${red ? 'Sin conexión, y no hay guardado un listado de estas fechas. Volverá a aparecer cuando haya conexión.'
        : (datos.error && datos.error.message) || 'Inténtalo de nuevo en unos minutos.'}
      reintentar=${datos.reintentar} />`;
  }

  return html`<div class="agenda">
    <div class="agenda__barra">
      <div class="chips" role="group" aria-label="Vista">
        ${VISTAS.map(([v, t]) => html`<${Chip} activo=${vista === v} onClick=${() => setVista(v)}>${t}<//>`)}
      </div>
      <${Boton} tipo="primario" icono="plus" onClick=${() => abrirNuevo(fecha)}>Nuevo evento<//>
    </div>
    <div class="agenda__periodo">
      <${Boton} tipo="texto" icono="atras" etiqueta="Anterior" onClick=${() => mover(-1)} />
      <h2 class="agenda__titulo" aria-live="polite">${tituloPeriodo(vista, fecha, hoyIso)}</h2>
      <${Boton} tipo="texto" icono="flecha" etiqueta="Siguiente" onClick=${() => mover(1)} />
      <${Boton} tipo="texto" disabled=${vista === 'semana' ? enHoy : fecha === hoyIso} onClick=${() => setFecha(hoyIso)}>Hoy<//>
    </div>
    <div class="chips chips--desliza" role="group" aria-label="Filtrar por persona">
      <${Chip} activo=${persona === 'todos'} onClick=${() => setPersona('todos')}>Todos<//>
      <${Chip} activo=${persona === 'comun'} onClick=${() => setPersona('comun')}>Común<//>
      ${personas.map((p) => html`<${Chip} key=${p.id} activo=${persona === p.id} onClick=${() => setPersona(p.id)}>${p.nombre}<//>`)}
    </div>
    ${aviso && html`<p class="nota nota--aviso" role="status"><${Icono} nombre="check" tam=${16} />${aviso}</p>`}
    ${datos.antiguo && html`<p class="nota nota--aviso" role="status">
      <${Icono} nombre=${datos.error.red ? 'sin-conexion' : 'alerta'} tam=${16} />
      <span>${datos.error.red ? 'Sin conexión.' : 'Google Calendar no responde.'} Se muestra lo guardado ${relativo(datos.guardadoEn) || 'antes'}.
        <button type="button" class="btn btn--texto agenda__reintento" onClick=${datos.reintentar}>Reintentar</button></span>
    </p>`}
    ${datos.listo && !datos.antiguo && datos.refrescando && html`<p class="texto-2 agenda__actualizando" role="status">Actualizando…</p>`}
    ${contenido}
    <${EventoHoja} abierta=${hoja.abierta} evento=${hoja.evento} fechaInicial=${hoja.fecha} hoyIso=${hoyIso}
      onCerrar=${() => setHoja((h) => ({ ...h, abierta: false }))} onGuardado=${alGuardar} />
  </div>`;
}
