// Piezas compartidas por Elementos, Incidencias y Profesionales.
import { html } from '../vendor/standalone.module.js';
import { Icono } from '../ui/icons.js';

/** Solo enlaces web: nada de javascript: ni otros esquemas. */
export function esUrlWeb(valor) {
  return /^https?:\/\/\S+$/i.test(String(valor || '').trim());
}

/** Enlace que abre fuera de la app, con icono. Si el valor no es una URL web, no pinta nada. */
export function EnlaceExterno({ href, children }) {
  if (!esUrlWeb(href)) return null;
  return html`<a class="casa-enlace" href=${href.trim()} target="_blank" rel="noopener noreferrer">
    <${Icono} nombre="externo" tam=${16} />${children}</a>`;
}

/** Texto de error de un campo `url`, o '' si está vacío o es válido. */
export function errorUrl(valor) {
  const v = String(valor || '').trim();
  return !v || esUrlWeb(v) ? '' : 'Pega un enlace que empiece por https://';
}

export const porNombre = (a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
