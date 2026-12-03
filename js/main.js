// Arranque de la app: modo guardado, réplica local, puerta de acceso y rutas.
import { html, render, useState, useEffect, useRef } from './vendor/standalone.module.js';
import { useRuta, navegar } from './router.js';
import { Shell } from './ui/shell.js';
import { Boton } from './ui/controls.js';
import { Vacio } from './ui/states.js';
import { iniciar, useEstadoSync, descartarRechazos } from './store.js';
import * as db from './db.js';
import { config } from './config.js';
import { aplicarModo, textoRechazos } from './lib/acceso.js';
import { Acceso } from './screens/acceso.js';
import { Hoy } from './screens/hoy.js';
import { Compra } from './screens/compra.js';
import { Ajustes } from './screens/ajustes.js';

const DESTINOS = [
  { ruta: '/hoy', etiqueta: 'Hoy', icono: 'casa' },
  { ruta: '/compra', etiqueta: 'Compra', icono: 'carrito' },
  { ruta: '/ajustes', etiqueta: 'Ajustes', icono: 'ajustes' },
];

// Pantallas por primer segmento de la ruta.
const PANTALLAS = { hoy: Hoy, compra: Compra, ajustes: Ajustes };

const ACCION_COMPRA = { id: 'compra', etiqueta: 'A la compra', icono: 'carrito', hacer: () => navegar('/compra?buscar=1') };

/** Registra el service worker (solo con config.swActivo) y avisa cuando hay una versión nueva esperando. */
function registrarSw(alHaberNueva) {
  if (!config.swActivo || !('serviceWorker' in navigator)) return;
  const habiaControl = !!navigator.serviceWorker.controller;
  let recargado = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (habiaControl && !recargado) { recargado = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && habiaControl) alHaberNueva(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) alHaberNueva(w); });
    });
  }).catch(() => { /* sin service worker la app funciona igual, solo sin caché propia */ });
}

function NoEncontrada() {
  return html`<${Vacio} titulo="Esta pantalla no existe" texto="Puede que el enlace esté mal escrito o sea antiguo."
    accion=${html`<${Boton} tipo="primario" onClick=${() => navegar('/hoy')}>Ir a Hoy<//>`} />`;
}

/**
 * inicial: {activa, caducada}. Sin sesión se pinta solo el acceso, sin barras de navegación.
 * Si la sesión se pierde con la app abierta (el servidor la rechaza), vuelve el acceso con el aviso de caducada.
 */
function App({ inicial }) {
  const r = useRuta();
  const sync = useEstadoSync();
  const [acceso, setAcceso] = useState(inicial);
  const [nueva, setNueva] = useState(null);
  const activa = useRef(inicial.activa);
  activa.current = acceso.activa;

  useEffect(() => { registrarSw(setNueva); }, []);
  // Solo el cambio a «sin_sesion» cuenta: justo tras entrar el estado anterior aún puede ser ese.
  useEffect(() => {
    if (sync.estado === 'sin_sesion' && activa.current) setAcceso({ activa: false, caducada: true });
  }, [sync.estado]);
  useEffect(() => { if (acceso.activa && r.partes[0] === 'acceso') navegar('/hoy', { reemplazar: true }); }, [acceso.activa, r.ruta]);

  if (!acceso.activa) return html`<${Acceso} caducada=${acceso.caducada} alEntrar=${() => setAcceso({ activa: true, caducada: false })} />`;

  const Pantalla = PANTALLAS[r.partes[0]] || (r.partes[0] === 'acceso' ? null : NoEncontrada);
  // La compra tiene su propio buscador: ahí sobra el «+».
  const acciones = r.partes[0] === 'compra' ? [] : [ACCION_COMPRA];
  const aviso = sync.rechazos.length > 0
    ? { texto: textoRechazos(sync.rechazos), accion: 'Entendido', onAccion: descartarRechazos }
    : nueva ? { texto: 'Nueva versión disponible', accion: 'Actualizar', onAccion: () => nueva.postMessage('SKIP_WAITING') } : null;

  return html`<${Shell} ruta=${r.ruta} destinos=${DESTINOS} acciones=${acciones} sync=${sync} aviso=${aviso}>
    ${Pantalla && html`<${Pantalla} ruta=${r.ruta} partes=${r.partes} query=${r.query} />`}
  <//>`;
}

async function arrancar() {
  const leer = (k) => db.leer(k).catch(() => null);
  const [modo, token, actor] = await Promise.all([leer('modo'), leer('token'), leer('actor')]);
  aplicarModo(modo);
  await iniciar();
  // Sin token pero con un actor guardado: ya hubo una sesión y ha caducado.
  render(html`<${App} inicial=${{ activa: !!token, caducada: !token && !!actor }} />`, document.getElementById('app'));
}

arrancar();
