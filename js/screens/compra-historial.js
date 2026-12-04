import { html, useEffect, useMemo, useRef, useState } from '../vendor/standalone.module.js';
import { Boton } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { Cargando, Vacio, ErrorEstado, Aviso } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar, cambiar, eliminar } from '../store.js';
import { fechaLarga } from '../lib/dates.js';
import { euros, cantidad as fmtCantidad } from '../lib/format.js';
import { agruparHistorial, capitaliza, estadoCarga, nombreCompra, cantidadVisible, aplicarPlan } from '../lib/compra.js';
import { TicketsMercadona } from './compra-tickets.js';

const DIAS_POR_PAGINA = 30;
const uuid = () => globalThis.crypto.randomUUID();
const esTicket = (c) => /^ticket:/.test(c.sesionId || '');
const costeDe = (c) => (typeof c.precio === 'number' ? c.precio * (typeof c.cantidad === 'number' ? c.cantidad : 1) : null);
const productos1 = (n) => (n === 1 ? '1 producto' : `${n} productos`);

/**
 * Hoja de una línea del historial: devolverla a la lista si se marcó por error, o eliminarla.
 * Si es de una compra cerrada a mano, también se puede eliminar la compra entera con su gasto en Dinero.
 * Borrar pide un segundo toque («Sí, …»), como en Dinero.
 */
function HojaLinea({ compra, compras, movimientos, lista, productos, onCerrar, onHecho }) {
  const [borrando, setBorrando] = useState(null); // null | 'linea' | 'compra'
  useEffect(() => setBorrando(null), [compra && compra.id]);

  let cuerpo = null;
  if (compra) {
    const NH = globalThis.NH;
    const sesion = compra.sesionId || '';
    const manual = !!sesion && !esTicket(compra);
    const deLaCompra = manual ? compras.filter((c) => c.sesionId === sesion) : [];
    const gasto = manual ? movimientos.find((m) => m.id === sesion) : null;
    const importe = gasto && typeof gasto.importe === 'number' ? Math.abs(gasto.importe) : null;
    const unica = manual && deLaCompra.length <= 1;
    const producto = compra.productoId ? productos.find((p) => p.id === compra.productoId) : null;
    const nombre = nombreCompra(compra, productos);
    const cant = cantidadVisible(compra.cantidad, compra.unidad, fmtCantidad);
    const coste = costeDe(compra);

    const devolver = () => {
      aplicarPlan(NH.shopping.planDevolverALista(compra, lista, { uuid }), { cambiar, eliminar });
      onHecho(`Ha vuelto a la lista: ${nombre}`);
    };
    const borrarLinea = () => { eliminar('Compras', compra.id); onHecho(`Quitado del historial: ${nombre}`); };
    const borrarCompra = () => {
      aplicarPlan(NH.shopping.planEliminarCompra(compras, sesion, movimientos, { uuid }), { cambiar, eliminar });
      onHecho(importe !== null ? `Compra eliminada, y su gasto de ${euros(importe)}` : 'Compra eliminada');
    };

    const estado = !sesion ? 'Comprado y sin cerrar todavía.'
      : !manual ? 'Viene de un ticket importado del correo.'
        : `Forma parte de la compra cerrada el ${fechaLarga(compra.fecha)}: ${productos1(deLaCompra.length)}${importe !== null ? `, con un gasto de ${euros(importe)} en Dinero` : ''}.`;
    const avisoCompra = importe !== null
      ? `Se quita${unica ? '' : 'n'} del historial ${unica ? 'el producto' : `los ${deLaCompra.length} productos`} y el gasto de ${euros(importe)} en Dinero.`
      : `Se quita${unica ? '' : 'n'} del historial ${unica ? 'el producto' : `los ${deLaCompra.length} productos`}.`;

    cuerpo = html`<div class="compra-hoja">
      <p class="compra-fila__meta">
        ${cant && html`<span>${cant}</span>`}
        ${compra.tienda && html`<span>${compra.tienda}</span>`}
        <span>${capitaliza(fechaLarga(compra.fecha))}</span>
        ${coste !== null && html`<span class="num">${euros(coste)}</span>`}
      </p>
      <p class="texto-2">${estado}</p>
      ${!sesion && producto && !producto.borrado && html`<${Boton} icono="lista" class="compra-hoja__accion" onClick=${devolver}>Devolver a la lista<//>`}
      ${!unica && (borrando === 'linea'
        ? html`<${Boton} tipo="texto" icono="basura" class="compra-peligro compra-hoja__accion" onClick=${borrarLinea}>Sí, quitar ${manual ? 'solo este producto' : 'del historial'}<//>`
        : html`<${Boton} tipo="texto" icono="basura" class="compra-peligro compra-hoja__accion" onClick=${() => setBorrando('linea')}>${manual ? 'Quitar solo este producto' : 'Quitar del historial'}<//>`)}
      ${manual && (borrando === 'compra'
        ? html`<p class="texto-2" role="status">${avisoCompra}</p>
          <${Boton} tipo="texto" icono="basura" class="compra-peligro compra-hoja__accion" onClick=${borrarCompra}>Sí, eliminar la compra<//>`
        : html`<${Boton} tipo="texto" icono="basura" class="compra-peligro compra-hoja__accion" onClick=${() => setBorrando('compra')}>${unica ? 'Eliminar la compra' : 'Eliminar la compra entera'}<//>`)}
    </div>`;
  }

  return html`<${Hoja} abierta=${!!compra} titulo=${compra ? nombreCompra(compra, productos) : 'Compra'} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cerrar<//>`}>${cuerpo}<//>`;
}

/** Pestaña «Historial»: compras hechas, por fecha y de la más reciente a la más antigua. Un toque abre la línea. */
export function Historial() {
  const compras = useTabla('Compras');
  const productos = useTabla('Productos');
  const movimientos = useTabla('Movimientos');
  const lista = useTabla('Lista');
  const sync = useEstadoSync();
  const [dias, setDias] = useState(DIAS_POR_PAGINA);
  const [abiertaId, setAbiertaId] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const reloj = useRef(null);
  const grupos = useMemo(() => agruparHistorial(compras), [compras]);
  const abierta = abiertaId ? compras.find((c) => c.id === abiertaId) || null : null;

  useEffect(() => () => clearTimeout(reloj.current), []);
  const hecho = (texto) => {
    setAbiertaId(null);
    setMensaje(texto);
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => setMensaje(''), 4000);
  };

  const hoja = html`<${HojaLinea} compra=${abierta} compras=${compras} movimientos=${movimientos} lista=${lista} productos=${productos}
    onCerrar=${() => setAbiertaId(null)} onHecho=${hecho} />
    ${mensaje && html`<${Aviso} texto=${mensaje} /><div class="compra-espacio-aviso" aria-hidden="true"></div>`}`;

  if (compras.length === 0) {
    const carga = estadoCarga(sync, false);
    if (carga === 'cargando') return html`<${Cargando} filas=${4} etiqueta="Cargando el historial" />`;
    if (carga === 'error') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    return html`<${TicketsMercadona} />
      <${Vacio} titulo="Todavía no hay compras"
      texto="Cada producto que marques como comprado, o que venga en un ticket, quedará aquí con su fecha." />
      ${hoja}`;
  }

  return html`<${TicketsMercadona} />
    ${grupos.slice(0, dias).map((g) => html`<section class="bloque" aria-label=${capitaliza(fechaLarga(g.fecha))}>
      <div class="bloque__cabecera"><h2 class="compra-grupo">${capitaliza(fechaLarga(g.fecha))}</h2></div>
      <ul class="filas">
        ${g.compras.map((c) => {
          const total = costeDe(c);
          return html`<li><button type="button" class="fila fila--boton" onClick=${() => setAbiertaId(c.id)}>
            <span class="fila__principal"><span class="fila__titulo">${nombreCompra(c, productos)}</span>
              <span class="compra-fila__meta">
                ${cantidadVisible(c.cantidad, c.unidad, fmtCantidad) && html`<span>${cantidadVisible(c.cantidad, c.unidad, fmtCantidad)}</span>`}
                ${c.tienda && html`<span>${c.tienda}</span>`}
                ${!c.sesionId && html`<span>Sin cerrar</span>`}
              </span></span>
            ${total !== null && html`<span class="compra-fila__coste num">${euros(total)}</span>`}
          </button></li>`;
        })}
      </ul>
    </section>`)}
    ${grupos.length > dias && html`<${Boton} onClick=${() => setDias(dias + DIAS_POR_PAGINA)}>Ver días anteriores<//>`}
    ${hoja}`;
}
