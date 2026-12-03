import { html } from '../vendor/standalone.module.js';
import { Cabecera } from '../ui/shell.js';
import { VentilacionCasa } from './casa-ventilacion.js';
import { Elementos } from './casa-elementos.js';
import { Incidencias } from './casa-incidencias.js';
import { Profesionales } from './casa-profesionales.js';

const PESTANAS = [
  { clave: undefined, etiqueta: 'Ventilación', ruta: '/casa', Sub: VentilacionCasa },
  { clave: 'elementos', etiqueta: 'Elementos', ruta: '/casa/elementos', Sub: Elementos },
  { clave: 'incidencias', etiqueta: 'Incidencias', ruta: '/casa/incidencias', Sub: Incidencias },
  { clave: 'profesionales', etiqueta: 'Profesionales', ruta: '/casa/profesionales', Sub: Profesionales },
];

/** Casa: ventilación, elementos y sus revisiones, incidencias y profesionales. */
export function Casa({ partes = [], query }) {
  const actual = PESTANAS.find((p) => p.clave === partes[1]) || PESTANAS[0];
  const Sub = actual.Sub;
  return html`
    <${Cabecera} titulo="Casa" />
    <nav class="pestanas" aria-label="Casa">
      ${PESTANAS.map((p) => html`<a class="pestana" href=${'#' + p.ruta} aria-current=${p === actual ? 'page' : null}>${p.etiqueta}</a>`)}
    </nav>
    <${Sub} partes=${partes} query=${query} />`;
}
