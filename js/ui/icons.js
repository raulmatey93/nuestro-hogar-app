import { html } from '../vendor/standalone.module.js';
import { ICONOS } from './icon-data.js';

/** Icono de Lucide incrustado. Decorativo salvo que lleve `titulo`. */
export function Icono({ nombre, tam = 20, titulo }) {
  const cuerpo = ICONOS[nombre];
  if (!cuerpo) return null;
  return html`<svg class="icono" width=${tam} height=${tam} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden=${titulo ? null : 'true'} role=${titulo ? 'img' : null} aria-label=${titulo || null}
    focusable="false" dangerouslySetInnerHTML=${{ __html: cuerpo }}></svg>`;
}
