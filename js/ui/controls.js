import { html, useRef } from '../vendor/standalone.module.js';
import { Icono } from './icons.js';
import { numero } from '../lib/format.js';

let contador = 0;
const nuevoId = (p) => `${p}-${++contador}`;

/** tipo: 'primario' | 'secundario' | 'texto'. Si solo lleva icono, `etiqueta` es obligatoria. */
export function Boton({ tipo = 'secundario', icono, etiqueta, ancho, ocupado, class: clase = '', type = 'button', children, ...resto }) {
  const soloIcono = icono && !children;
  const clases = ['btn', `btn--${tipo}`, soloIcono && 'btn--icono', ancho && 'btn--ancho', clase].filter(Boolean).join(' ');
  return html`<button type=${type} class=${clases} aria-label=${soloIcono ? etiqueta : null}
    aria-busy=${ocupado ? 'true' : null} ...${resto}>
    ${icono && html`<${Icono} nombre=${icono} tam=${18} />`}${children}
  </button>`;
}

export function Campo({ etiqueta, ayuda, error, id, multilinea, ...resto }) {
  // El id generado se guarda en una ref: estable entre renders (for y aria-describedby no cambian).
  const generado = useRef(null);
  if (!id && !resto.name && !generado.current) generado.current = nuevoId('campo');
  const idCampo = id || (resto.name ? `campo-${resto.name}` : generado.current);
  const idAyuda = `${idCampo}-ayuda`;
  const texto = error || ayuda || '';
  const props = {
    id: idCampo, class: 'campo__control', 'aria-invalid': error ? 'true' : null,
    'aria-describedby': texto ? idAyuda : null, ...resto,
  };
  return html`<div class="campo">
    <label class="campo__etiqueta" for=${idCampo}>${etiqueta}</label>
    ${multilinea ? html`<textarea rows="3" ...${props}></textarea>` : html`<input ...${props} />`}
    <p class=${'campo__ayuda' + (error ? ' campo__ayuda--error' : '')} id=${idAyuda} aria-live="polite">${texto}</p>
  </div>`;
}

export function Interruptor({ etiqueta, marcado, onCambio, disabled }) {
  return html`<label class="interruptor">
    <span>${etiqueta}</span>
    <input type="checkbox" role="switch" checked=${!!marcado} disabled=${disabled}
      onChange=${(e) => onCambio(e.currentTarget.checked)} />
  </label>`;
}

export function Cantidad({ valor, onCambio, min = 0, paso = 1, etiqueta = 'Cantidad' }) {
  const v = Number(valor) || 0;
  const redondea = (n) => Math.round(n * 1000) / 1000;
  return html`<div class="cantidad" role="group" aria-label=${etiqueta}>
    <${Boton} tipo="texto" icono="menos" etiqueta="Quitar uno" disabled=${v - paso < min}
      onClick=${() => onCambio(redondea(Math.max(min, v - paso)))} />
    <output aria-live="polite">${numero(v)}</output>
    <${Boton} tipo="texto" icono="plus" etiqueta="Añadir uno" onClick=${() => onCambio(redondea(v + paso))} />
  </div>`;
}

export function Chip({ activo, onClick, children, ...resto }) {
  return html`<button type="button" class="chip" aria-pressed=${activo ? 'true' : 'false'} onClick=${onClick} ...${resto}>${children}</button>`;
}
