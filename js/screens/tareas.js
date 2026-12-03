import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar, insertar, cambiar } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { fechaCorta, hoyMadrid } from '../lib/dates.js';
import { navegar } from '../router.js';
import { EditorTarea } from './tareas-editor.js';
import { completarTarea, saltarTarea, nombreResponsable, useAdultos, useAusencia, useDeshacer } from './tareas-comun.js';

const norm = (s) => globalThis.NH.util.normalizeText(s);

function Fila({ t, hoy, adultos, enPausa, onAbrir, onHecho, onSaltar, onChecklist }) {
  const NH = globalThis.NH;
  const plazo = NH.tareas.textoPlazo(t.fecha, hoy) || (t.fecha ? fechaCorta(t.fecha, hoy) : '');
  const vencida = !!t.fecha && t.fecha < hoy;
  const rutina = NH.tareas.esRutina(t);
  const checklist = NH.tareas.leerChecklist(t);
  const hechos = checklist.filter((x) => x.hecho).length;
  const repetir = NH.tareas.etiquetaRepetir(t.repetir);
  return html`<li class="tarea-fila">
    ${enPausa ? html`<span class="tarea-fila__hueco" aria-hidden="true"></span>`
      : html`<button type="button" class="tarea-fila__hecho" aria-label=${`Hecha: ${t.titulo}`} onClick=${onHecho}>
        <${Icono} nombre="circulo" tam=${24} /></button>`}
    <button type="button" class="tarea-fila__cuerpo" onClick=${onAbrir}>
      <span class="fila__principal">
        <span class="fila__titulo">${t.prioridad === 'urgente' && html`<span class="marca-urgente">urgente</span> `}${t.titulo}</span>
        <span class="tarea-fila__meta">
          ${enPausa && t.pausadaHasta && html`<span>Pausada hasta el ${fechaCorta(t.pausadaHasta, hoy)}</span>`}
          ${!enPausa && plazo && html`<span class=${vencida ? 'tarea-fila__vencida' : ''}>${plazo}</span>`}
          <span>${nombreResponsable(t.responsable, adultos)}</span>
          ${repetir && html`<span>${repetir}</span>`}
        </span>
      </span>
    </button>
    ${((!enPausa && checklist.length > 0) || (!enPausa && vencida && rutina)) && html`<div class="tarea-fila__extra">
      ${checklist.length > 0 && html`<details class="tarea-checklist">
        <summary>Checklist, ${hechos} de ${checklist.length}</summary>
        <ul>${checklist.map((c, i) => html`<li><label class="tarea-checklist__item">
          <input type="checkbox" checked=${c.hecho} onChange=${() => onChecklist(i)} /><span>${c.texto}</span></label></li>`)}</ul>
      </details>`}
      ${vencida && rutina && html`<${Boton} tipo="texto" icono="saltar" onClick=${onSaltar}>Saltar esta vez<//>`}
    </div>`}
  </li>`;
}

/** Rutinas domésticas sugeridas que aún no existen como tarea; se activan con un toque. */
function RutinasSugeridas({ tareas, hoy, abiertaPorDefecto }) {
  const NH = globalThis.NH;
  const pendientes = useMemo(() => {
    const existentes = new Set(tareas.map((t) => norm(t.titulo)));
    return NH.tareas.rutinasSugeridas().filter((s) => !existentes.has(norm(s.titulo)));
  }, [tareas]);
  if (pendientes.length === 0) return null;
  const activar = (s) => insertar('Tareas', NH.tareas.tareaDesdeRutina(s, hoy));
  const cuerpo = html`
    <p class="texto-2">Son rutinas habituales de casa, no datos vuestros. Al activarlas puedes cambiar la frecuencia tocando cada tarea.</p>
    <ul class="filas">
      ${pendientes.map((s) => html`<li><div class="fila">
        <span class="fila__principal"><span class="fila__titulo">${s.titulo}</span>
          <span class="fila__meta">${NH.tareas.etiquetaRepetir(s.repetir)}</span></span>
        <${Boton} tipo="texto" icono="plus" onClick=${() => activar(s)}>Activar<//>
      </div></li>`)}
    </ul>
    <${Boton} icono="plus" onClick=${() => pendientes.forEach(activar)}>Activar todas<//>`;
  if (abiertaPorDefecto) {
    return html`<section class="bloque" aria-labelledby="rutinas-titulo"><h2 id="rutinas-titulo">Rutinas sugeridas</h2>${cuerpo}</section>`;
  }
  return html`<details class="tareas-sugeridas"><summary>Rutinas sugeridas (${pendientes.length})</summary>${cuerpo}</details>`;
}

function HojaAusencia({ abierta, ausencia, onCerrar }) {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!abierta) return;
    setDesde((ausencia && ausencia.desde) || ''); setHasta((ausencia && ausencia.hasta) || ''); setError('');
  }, [abierta]);
  const guardar = () => {
    if (!desde || !hasta) { setError('Indica desde cuándo y hasta cuándo.'); return; }
    if (hasta < desde) { setError('La vuelta no puede ser anterior a la salida.'); return; }
    cambiar('Ajustes', 'ausencia', { valor: { desde, hasta } });
    onCerrar();
  };
  const quitar = () => { cambiar('Ajustes', 'ausencia', { valor: {} }); onCerrar(); };
  return html`<${Hoja} abierta=${abierta} titulo="Modo ausencia" onCerrar=${onCerrar}
    pie=${html`${ausencia && ausencia.desde && html`<${Boton} onClick=${quitar}>Quitar<//>`}<${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    <p>Durante la ausencia las rutinas no aparecen en Hoy ni avisan, y no se acumulan. Las tareas puntuales siguen igual.</p>
    <${Campo} etiqueta="Desde" name="ausencia-desde" type="date" value=${desde} onInput=${(e) => { setError(''); setDesde(e.currentTarget.value); }} />
    <${Campo} etiqueta="Hasta" name="ausencia-hasta" type="date" value=${hasta} onInput=${(e) => { setError(''); setHasta(e.currentTarget.value); }} error=${error} />
  <//>`;
}

/** Agenda › Tareas: urgentes, de la semana, más adelante, sin fecha y en pausa; rutinas sugeridas si no hay nada. */
export function Tareas({ query }) {
  const tareas = useTabla('Tareas');
  const historial = useTabla('HistorialTareas');
  const sync = useEstadoSync();
  const adultos = useAdultos();
  const ausencia = useAusencia();
  const hoy = hoyMadrid();
  const [ed, setEd] = useState(null);
  const [ausOpen, setAusOpen] = useState(false);
  const [aviso, mostrar] = useDeshacer();
  const NH = globalThis.NH;

  const nueva = () => ({ responsable: 'ambos', prioridad: 'conveniente', area: 'hogar', fecha: hoy });
  const pedirNuevo = query && query.get('nuevo');
  useEffect(() => {
    if (!pedirNuevo) return;
    setEd(nueva());
    navegar('/agenda/tareas', { reemplazar: true });
  }, [pedirNuevo]);

  const ausente = NH.tareas.enAusencia(ausencia, hoy);
  const grupos = useMemo(() => NH.tareas.agrupar(tareas, hoy, { ausencia }), [tareas, hoy, ausencia]);
  const recientes = useMemo(() => {
    const desde = NH.util.addDays(hoy, -14);
    return historial.filter((h) => h.fecha && h.fecha >= desde)
      .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.creado || '').localeCompare(String(a.creado || '')))
      .slice(0, 8);
  }, [historial, hoy]);

  const hecho = (t) => { const deshacer = completarTarea(t, hoy); mostrar(`Hecha: ${t.titulo}`, deshacer); };
  const saltar = (t) => {
    const deshacer = saltarTarea(t, hoy);
    if (deshacer) mostrar(`Saltada: ${t.titulo}`, deshacer);
  };
  const marcarPaso = (t, i) => {
    const lista = NH.tareas.leerChecklist(t).map((c, j) => (j === i ? { ...c, hecho: !c.hecho } : c));
    cambiar('Tareas', t.id, { checklist: lista });
  };

  if (tareas.length === 0) {
    const fase = faseCarga(false, sync);
    if (fase === 'cargando') return html`<${Cargando} filas=${4} etiqueta="Cargando las tareas" />`;
    if (fase === 'error' || fase === 'sin_sesion') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    return html`<div class="tareas">
      <${Vacio} titulo="Todavía no hay tareas"
        texto="Aquí van las tareas de casa y las rutinas que se repiten. Crea una, o activa rutinas habituales con un toque."
        accion=${html`<${Boton} tipo="primario" icono="plus" onClick=${() => setEd(nueva())}>Nueva tarea<//>`} />
      <${RutinasSugeridas} tareas=${tareas} hoy=${hoy} abiertaPorDefecto=${true} />
      <${EditorTarea} inicial=${ed} adultos=${adultos} onCerrar=${() => setEd(null)} />
    </div>`;
  }

  const SECCIONES = [
    ['urgente', 'Urgente'], ['semana', 'Esta semana'], ['masAdelante', 'Más adelante'], ['sinFecha', 'Sin fecha'], ['pausadas', 'En pausa'],
  ];
  const hayPendientes = SECCIONES.some(([k]) => grupos[k].length > 0);

  return html`<div class="tareas">
    <div class="tareas-barra">
      <${Boton} tipo="primario" icono="plus" onClick=${() => setEd(nueva())}>Nueva tarea<//>
      <${Boton} tipo="texto" icono="pausa" onClick=${() => setAusOpen(true)}>Modo ausencia<//>
    </div>
    ${ausente && html`<p class="nota nota--aviso"><${Icono} nombre="pausa" tam=${18} />
      <span>Estáis de ausencia${ausencia.hasta ? ` hasta el ${fechaCorta(ausencia.hasta, hoy)}` : ''}: las rutinas no aparecen en Hoy ni avisan.</span></p>`}
    ${!hayPendientes && html`<p class="nota"><${Icono} nombre="circulo-check" tam=${18} /><span>No queda nada pendiente.</span></p>`}
    ${SECCIONES.map(([clave, titulo]) => grupos[clave].length > 0 && html`<section class="bloque" aria-labelledby=${`tareas-${clave}`}>
      <div class="bloque__cabecera"><h2 id=${`tareas-${clave}`}>${titulo}</h2><span class="texto-2 num">${grupos[clave].length}</span></div>
      <ul class="filas">
        ${grupos[clave].map((t) => html`<${Fila} key=${t.id} t=${t} hoy=${hoy} adultos=${adultos} enPausa=${clave === 'pausadas'}
          onAbrir=${() => setEd(t)} onHecho=${() => hecho(t)} onSaltar=${() => saltar(t)} onChecklist=${(i) => marcarPaso(t, i)} />`)}
      </ul>
    </section>`)}
    ${recientes.length > 0 && html`<section class="bloque" aria-labelledby="tareas-hechas">
      <div class="bloque__cabecera"><h2 id="tareas-hechas">Hechas hace poco</h2></div>
      <ul class="filas">
        ${recientes.map((h) => {
          const quien = adultos.find((a) => a.id === h.hechaPor);
          return html`<li><div class="fila"><span class="fila__principal"><span class="fila__titulo">${h.titulo}</span>
            <span class="tarea-fila__meta"><span>${fechaCorta(h.fecha, hoy)}</span>${quien && html`<span>${quien.nombre}</span>`}</span></span></div></li>`;
        })}
      </ul>
    </section>`}
    <${RutinasSugeridas} tareas=${tareas} hoy=${hoy} />
    <${EditorTarea} inicial=${ed} adultos=${adultos} onCerrar=${() => setEd(null)} />
    <${HojaAusencia} abierta=${ausOpen} ausencia=${ausencia} onCerrar=${() => setAusOpen(false)} />
    ${aviso}
  </div>`;
}
