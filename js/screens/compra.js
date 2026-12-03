import { html, useEffect } from '../vendor/standalone.module.js';
import { Cabecera } from '../ui/shell.js';
import { setIntervalo } from '../store.js';
import { crearRitmo } from '../lib/ritmo.js';
import { Lista } from './compra-lista.js';
import { Preparar } from './compra-preparar.js';
import { Catalogo } from './compra-catalogo.js';
import { Historial } from './compra-historial.js';

const PESTANAS = [
  { clave: undefined, etiqueta: 'Lista', ruta: '/compra' },
  { clave: 'preparar', etiqueta: 'Preparar', ruta: '/compra/preparar' },
  { clave: 'catalogo', etiqueta: 'Catálogo', ruta: '/compra/catalogo' },
  { clave: 'historial', etiqueta: 'Historial', ruta: '/compra/historial' },
];

/** Pantalla Compra: pestañas y subpantalla según la ruta. Sondeo rápido mientras se usa. */
export function Compra({ partes = [], query }) {
  useEffect(() => {
    // 10 s mientras alguien usa Compra; 60 s si pasan 5 min sin tocarla, y vuelve a 10 s al tocarla.
    const ritmo = crearRitmo({ fijar: setIntervalo });
    const toque = () => ritmo.interaccion();
    const eventos = ['pointerdown', 'keydown', 'input'];
    eventos.forEach((e) => document.addEventListener(e, toque, { passive: true, capture: true }));
    ritmo.iniciar();
    return () => {
      eventos.forEach((e) => document.removeEventListener(e, toque, { capture: true }));
      ritmo.parar();
    };
  }, []);

  const actual = PESTANAS.find((p) => p.clave === partes[1]) || PESTANAS[0];
  const buscar = !!query && query.get('buscar') === '1';
  const Sub = { preparar: Preparar, catalogo: Catalogo, historial: Historial }[actual.clave] || null;

  return html`
    <${Cabecera} titulo="Compra" />
    <nav class="pestanas" aria-label="Compra">
      ${PESTANAS.map((p) => html`<a class="pestana" href=${'#' + p.ruta} aria-current=${p === actual ? 'page' : null}>${p.etiqueta}</a>`)}
    </nav>
    ${Sub ? html`<${Sub} />` : html`<${Lista} buscar=${buscar} />`}`;
}
