// Hoy · tarjeta de citas y marcas de la franja, desde el calendario familiar (Google Calendar).
import { html, useMemo } from '../vendor/standalone.module.js';
import { useTabla } from '../store.js';
import { useAgenda } from './agenda-datos.js';

const agenda = () => globalThis.NH.agenda;
const MAX_FILAS = 4;
const TEMPRANO = '10:00'; // lo de mañana solo entra si empieza antes de esta hora

const rangoHoy = (hoyIso) => ({ desde: hoyIso, hasta: agenda().sumarDias(hoyIso, 1) });

/** Citas de hoy como marcas de la franja: [{ desde, hasta, tipo: 'evento', etiqueta }]. Solo las que tienen hora. */
export function useMarcasAgenda(hoyIso) {
  const rango = useMemo(() => rangoHoy(hoyIso), [hoyIso]);
  const datos = useAgenda(rango);
  return useMemo(() => {
    if (!datos.listo) return [];
    const ini = `${hoyIso}T00:00`;
    const fin = `${hoyIso}T23:59`;
    return agenda().delDia(datos.eventos, hoyIso)
      .filter((ev) => !ev.todoElDia)
      .map((ev) => ({
        desde: ev.inicio < ini ? ini : ev.inicio,
        hasta: ev.fin > fin ? fin : ev.fin,
        tipo: 'evento',
        etiqueta: ev.titulo,
      }));
  }, [datos.listo, datos.eventos, hoyIso]);
}

function Fila({ ev, fecha, esManana, nombres, pasado, ahoraLocal }) {
  const hora = ev.todoElDia ? 'Todo el día'
    : ev.inicio.slice(0, 10) < fecha ? 'Sigue'
    : (esManana ? `Mañana ${ev.inicio.slice(11, 16)}` : ev.inicio.slice(11, 16));
  const quien = nombres.get(ev.persona) || 'Común';
  return html`<li><a class=${'fila agenda-fila' + (pasado ? ' agenda-fila--pasada' : '')} href="#/agenda"
    aria-current=${!pasado && !ev.todoElDia && ev.inicio <= ahoraLocal && ahoraLocal < ev.fin ? 'true' : null}>
    <span class="agenda-fila__hora num"><span>${hora}</span></span>
    <span class="fila__principal">
      <span class="fila__titulo">${ev.titulo}</span>
      <span class="fila__meta">${[quien, ev.lugar].filter(Boolean).join(', ')}</span>
    </span>
  </a></li>`;
}

export function TarjetaAgenda({ hoyIso, ahora }) {
  const rango = useMemo(() => rangoHoy(hoyIso), [hoyIso]);
  const datos = useAgenda(rango);
  const personas = useTabla('Personas');
  const nombres = useMemo(() => new Map([['comun', 'Común'], ...personas.map((p) => [p.id, p.nombre])]), [personas]);

  if (!datos.listo) return null;
  const manana = agenda().sumarDias(hoyIso, 1);
  const hoy = agenda().delDia(datos.eventos, hoyIso);
  const tempranoManana = agenda().delDia(datos.eventos, manana)
    .filter((ev) => !ev.todoElDia && ev.inicio.slice(0, 10) === manana && ev.inicio.slice(11, 16) < TEMPRANO);
  if (hoy.length + tempranoManana.length === 0) return null;

  const ahoraLocal = agenda().msALocal((ahora || new Date()).getTime());
  const filas = [...hoy.map((ev) => ({ ev, fecha: hoyIso })), ...tempranoManana.map((ev) => ({ ev, fecha: manana }))];
  const visibles = filas.slice(0, MAX_FILAS);
  const resto = filas.length - visibles.length;

  return html`<section class="bloque" aria-labelledby="hoy-agenda">
    <div class="bloque__cabecera"><h2 id="hoy-agenda">Citas</h2><a class="btn btn--texto" href="#/agenda">Ver la agenda</a></div>
    <ul class="filas">
      ${visibles.map(({ ev, fecha }) => html`<${Fila} key=${ev.id + fecha} ev=${ev} fecha=${fecha} esManana=${fecha !== hoyIso} nombres=${nombres}
        ahoraLocal=${ahoraLocal} pasado=${fecha === hoyIso && !ev.todoElDia && ev.fin <= ahoraLocal} />`)}
    </ul>
    ${resto > 0 && html`<p class="texto-2">Y ${resto === 1 ? 'una más' : `${resto} más`} en la agenda.</p>`}
  </section>`;
}
