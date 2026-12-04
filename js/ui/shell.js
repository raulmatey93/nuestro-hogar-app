import { html, useState } from '../vendor/standalone.module.js';
import { Icono } from './icons.js';
import { Hoja } from './sheet.js';
import { Aviso } from './states.js';
import { relativo } from '../lib/dates.js';

const dentro = (ruta, base) => ruta === base || ruta.startsWith(base + '/');
const activo = (ruta, destino) => dentro(ruta, destino.ruta) || (destino.tambien || []).some((b) => dentro(ruta, b));

// El enlace de saltar no puede usar href="#principal": el hash es del router.
const saltar = (e) => {
  e.preventDefault();
  const principal = document.getElementById('principal');
  if (principal) principal.focus();
};

/**
 * destinos: [{ruta, etiqueta, icono, tambien?: [rutas que también lo marcan]}].
 * acciones: [{id, etiqueta, icono, hacer()}] para el botón «+». Con una sola, el «+» la ejecuta.
 * aviso: {texto, accion, onAccion} para el aviso flotante (cambios rechazados, nueva versión).
 */
export function Shell({ ruta, destinos, acciones = [], sync, aviso, children }) {
  const [panel, setPanel] = useState(false);
  const anadir = () => (acciones.length === 1 ? acciones[0].hacer() : setPanel(true));
  const elegir = (a) => { setPanel(false); a.hacer(); };

  return html`<div class="app">
    <a class="saltar" href="#principal" onClick=${saltar}>Saltar al contenido</a>
    <aside class="app__lateral" aria-label="Secciones">
      <div class="lateral">
        <a class="lateral__marca" href="#/hoy">Nuestro Hogar</a>
        ${acciones.length > 0 && html`<button type="button" class="btn" onClick=${anadir}>
          <${Icono} nombre="plus" tam=${18} />Añadir</button>`}
        <nav class="lateral__nav">
          ${destinos.map((d) => html`<a class="lateral__item" href=${'#' + d.ruta}
            aria-current=${activo(ruta, d) ? 'page' : null}>
            <${Icono} nombre=${d.icono} />${d.etiqueta}</a>`)}
        </nav>
        <div class="lateral__pie"><${EstadoSync} ...${sync} siempre /></div>
      </div>
    </aside>

    <main class="app__principal" id="principal" tabindex="-1">
      <${EstadoSync} ...${sync} />
      ${sync.sinGuardar && html`<p class="nota-aviso" role="status"><${Icono} nombre="alerta" tam=${16} />
        Este dispositivo no puede guardar datos sin conexión. Lo que hagas se perderá si cierras la app.</p>`}
      ${children}
    </main>
    ${aviso && html`<${Aviso} ...${aviso} />`}

    ${acciones.length > 0 && html`<button type="button" class="boton-anadir" onClick=${anadir} aria-label="Añadir">
      <${Icono} nombre="plus" tam=${26} /></button>`}

    <nav class="tabbar" style=${`--n:${destinos.length}`} aria-label="Secciones">
      ${destinos.map((d) => html`<a class="tabbar__item" href=${'#' + d.ruta}
        aria-current=${activo(ruta, d) ? 'page' : null}>
        <span class="tabbar__icono"><${Icono} nombre=${d.icono} tam=${22} /></span><span class="tabbar__texto">${d.etiqueta}</span></a>`)}
    </nav>

    <${Hoja} abierta=${panel} titulo="Añadir" onCerrar=${() => setPanel(false)}>
      <ul class="acciones-rapidas">
        ${acciones.map((a) => html`<li><button type="button" class="accion-rapida" onClick=${() => elegir(a)}>
          <${Icono} nombre=${a.icono} tam=${22} />${a.etiqueta}</button></li>`)}
      </ul>
    <//>
  </div>`;
}

/** Título de pantalla con texto secundario y acciones a la derecha. */
export function Cabecera({ titulo, subtitulo, children }) {
  return html`<header class="cabecera">
    <div class="cabecera__textos">
      <h1>${titulo}</h1>
      ${subtitulo && html`<p class="texto-2">${subtitulo}</p>`}
    </div>
    ${children && html`<div class="cabecera__acciones">${children}</div>`}
  </header>`;
}

/**
 * Estado de sincronización. En el contenido solo aparece cuando hay algo que contar
 * (sin conexión, error, sesión caducada); en la barra lateral, siempre.
 */
export function EstadoSync({ estado = 'ok', ultima, pendientes = 0, siempre = false }) {
  const cola = pendientes > 0 ? ` ${pendientes === 1 ? 'Un cambio pendiente' : `${pendientes} cambios pendientes`}.` : '';
  if (estado === 'sin_conexion') {
    return html`<p class="estado-sync estado-sync--aviso" role="status"><${Icono} nombre="sin-conexion" tam=${16} />
      Sin conexión. Lo que hagas se guardará al volver.${cola}</p>`;
  }
  if (estado === 'error') {
    return html`<p class="estado-sync estado-sync--aviso" role="status"><${Icono} nombre="alerta" tam=${16} />
      No se ha podido sincronizar; se reintentará sola.${cola}</p>`;
  }
  if (estado === 'sin_sesion') {
    return html`<p class="estado-sync estado-sync--aviso" role="status"><${Icono} nombre="usuario" tam=${16} />
      La sesión de este dispositivo ha caducado. <a href="#/acceso">Volver a entrar</a></p>`;
  }
  if (!siempre) return null;
  const texto = estado === 'sincronizando' ? 'Sincronizando' : ultima ? `Al día, ${relativo(ultima)}` : 'Sin sincronizar todavía';
  // Sin role="status": «Al día, hace 2 min» cambia con cada sondeo y el lector de pantalla lo anunciaría siempre.
  // Solo los cambios de estado de arriba (sin conexión, error, sesión caducada) se anuncian.
  return html`<p class="estado-sync"><${Icono} nombre="refrescar" tam=${14} />${texto}</p>`;
}
