import { html, render, useEffect, useRef } from '../vendor/standalone.module.js';
import { Boton } from './controls.js';

/** Esqueleto con la forma de lo que viene. */
export function Cargando({ filas = 3, etiqueta = 'Cargando' }) {
  return html`<div class="esqueleto" role="status" aria-label=${etiqueta}>
    ${Array.from({ length: filas }, () => html`<div class="esqueleto__fila"></div>`)}
  </div>`;
}

/** Qué va aquí y la acción que lo llena. */
export function Vacio({ titulo, texto, accion }) {
  return html`<div class="vacio">
    <h2>${titulo}</h2>
    ${texto && html`<p>${texto}</p>`}
    ${accion}
  </div>`;
}

/** Qué falló y qué hacer. */
export function ErrorEstado({ titulo = 'No se ha podido cargar', texto, reintentar }) {
  return html`<div class="estado-error" role="alert">
    <h2>${titulo}</h2>
    ${texto && html`<p>${texto}</p>`}
    ${reintentar && html`<${Boton} onClick=${reintentar} icono="refrescar">Reintentar<//>`}
  </div>`;
}

// Contenedor único de los avisos flotantes (cambios rechazados, «Nueva versión», «Deshacer»): así se apilan
// en vez de taparse. Es también la región viva que los anuncia, y persiste entre avisos.
function contenedorAvisos() {
  let c = document.getElementById('avisos');
  if (!c) {
    c = document.createElement('div');
    c.id = 'avisos';
    c.className = 'avisos';
    c.setAttribute('role', 'status');
    document.body.appendChild(c);
  }
  return c;
}

function AvisoVista({ texto, accion, onAccion }) {
  return html`<div class="aviso">
    <span>${texto}</span>
    ${accion && html`<${Boton} tipo="texto" onClick=${onAccion}>${accion}<//>`}
  </div>`;
}

/** Aviso breve con una acción (p. ej. «Deshacer»). Se apila sobre la barra inferior con los demás avisos. */
export function Aviso(props) {
  const nodo = useRef(null);
  if (!nodo.current) nodo.current = document.createElement('div');
  useEffect(() => {
    contenedorAvisos().appendChild(nodo.current);
    return () => { render(null, nodo.current); nodo.current.remove(); };
  }, []);
  useEffect(() => { render(html`<${AvisoVista} ...${props} />`, nodo.current); });
  return null;
}
