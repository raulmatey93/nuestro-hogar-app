import { html } from '../vendor/standalone.module.js';
import { Cabecera } from '../ui/shell.js';
import { Calendario } from './agenda-calendario.js';
import { Tareas } from './tareas.js';

const PESTANAS = [
  { clave: undefined, etiqueta: 'Calendario', ruta: '/agenda' },
  { clave: 'tareas', etiqueta: 'Tareas', ruta: '/agenda/tareas' },
];

/** Agenda: eventos del calendario familiar y tareas. Cada pestaña recibe partes y query de la ruta. */
export function Agenda({ partes = [], query }) {
  const actual = PESTANAS.find((p) => p.clave === partes[1]) || PESTANAS[0];
  const Sub = actual.clave === 'tareas' ? Tareas : Calendario;
  return html`
    <${Cabecera} titulo="Agenda" />
    <nav class="pestanas" aria-label="Agenda">
      ${PESTANAS.map((p) => html`<a class="pestana" href=${'#' + p.ruta} aria-current=${p === actual ? 'page' : null}>${p.etiqueta}</a>`)}
    </nav>
    <${Sub} partes=${partes} query=${query} />`;
}
