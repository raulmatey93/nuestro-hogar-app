// F7b · tarjeta de Hoy: paquetes en camino y los que llegan hoy o mañana. null si no hay nada en camino.
import { html, useMemo } from '../vendor/standalone.module.js';
import { useTabla } from '../store.js';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function nombre(p) {
  const a = globalThis.NH.pedidos.articulos(p);
  return `${p.tienda || 'Pedido'}${a.length ? `: ${a[0].nombre}${a.length > 1 ? ` y ${a.length - 1} más` : ''}` : ''}`;
}

export function TarjetaPaquetes({ hoyIso }) {
  const pedidos = useTabla('Pedidos');
  const datos = useMemo(() => {
    const NH = globalThis.NH;
    return { abiertos: pedidos.filter((p) => NH.pedidos.porLlegar(p, hoyIso)), llegan: NH.pedidos.llegadas(pedidos, hoyIso) };
  }, [pedidos, hoyIso]);
  if (datos.abiertos.length === 0) return null;
  const { hoy, manana } = datos.llegan;

  return html`<section class="bloque" aria-labelledby="hoy-paquetes">
    <div class="bloque__cabecera">
      <h2 id="hoy-paquetes">Paquetes</h2>
      <a class="btn btn--texto" href="#/paquetes">Ver los pedidos</a>
    </div>
    <p class="texto-2">${plural(datos.abiertos.length, 'pedido en camino', 'pedidos en camino')}.</p>
    ${(hoy.length > 0 || manana.length > 0) && html`<ul class="hoy-lista">
      ${hoy.map((p) => html`<li><span class="fila__titulo">${nombre(p)}</span><span class="fila__meta">Llega hoy</span></li>`)}
      ${manana.map((p) => html`<li><span class="fila__titulo">${nombre(p)}</span><span class="fila__meta">Llega mañana</span></li>`)}
    </ul>`}
  </section>`;
}

/** Entregas previstas hoy como marcas de la franja: [{desde, hasta, tipo: 'entrega', etiqueta}].
 *  Los pedidos solo tienen día de llegada, no hora: no se inventa una. Vacío hasta que haya una hora de entrega real. */
export function marcasPaquetes() {
  return [];
}
