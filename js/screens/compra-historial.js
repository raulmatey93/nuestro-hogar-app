import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton } from '../ui/controls.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar } from '../store.js';
import { fechaLarga } from '../lib/dates.js';
import { euros, cantidad as fmtCantidad } from '../lib/format.js';
import { agruparHistorial, capitaliza, estadoCarga, nombreCompra, cantidadVisible } from '../lib/compra.js';
import { TicketsMercadona } from './compra-tickets.js';

const DIAS_POR_PAGINA = 30;

/** Pestaña «Historial»: compras hechas, por fecha y de la más reciente a la más antigua. */
export function Historial() {
  const compras = useTabla('Compras');
  const productos = useTabla('Productos');
  const sync = useEstadoSync();
  const [dias, setDias] = useState(DIAS_POR_PAGINA);
  const grupos = useMemo(() => agruparHistorial(compras), [compras]);

  if (compras.length === 0) {
    const carga = estadoCarga(sync, false);
    if (carga === 'cargando') return html`<${Cargando} filas=${4} etiqueta="Cargando el historial" />`;
    if (carga === 'error') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    return html`<${TicketsMercadona} />
      <${Vacio} titulo="Todavía no hay compras"
      texto="Cada producto que marques como comprado, o que venga en un ticket, quedará aquí con su fecha." />`;
  }

  return html`<${TicketsMercadona} />
    ${grupos.slice(0, dias).map((g) => html`<section class="bloque" aria-label=${capitaliza(fechaLarga(g.fecha))}>
      <div class="bloque__cabecera"><h2 class="compra-grupo">${capitaliza(fechaLarga(g.fecha))}</h2></div>
      <ul class="filas">
        ${g.compras.map((c) => {
          const total = typeof c.precio === 'number' ? c.precio * (typeof c.cantidad === 'number' ? c.cantidad : 1) : null;
          return html`<li><div class="fila">
            <span class="fila__principal"><span class="fila__titulo">${nombreCompra(c, productos)}</span>
              <span class="compra-fila__meta">
                ${cantidadVisible(c.cantidad, c.unidad, fmtCantidad) && html`<span>${cantidadVisible(c.cantidad, c.unidad, fmtCantidad)}</span>`}
                ${c.tienda && html`<span>${c.tienda}</span>`}
                ${!c.sesionId && html`<span>Sin cerrar</span>`}
              </span></span>
            ${total !== null && html`<span class="compra-fila__coste num">${euros(total)}</span>`}
          </div></li>`;
        })}
      </ul>
    </section>`)}
    ${grupos.length > dias && html`<${Boton} onClick=${() => setDias(dias + DIAS_POR_PAGINA)}>Ver días anteriores<//>`}`;
}
