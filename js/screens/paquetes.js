import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Cabecera } from '../ui/shell.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar, cambiar } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { hoyMadrid, fechaCorta } from '../lib/dates.js';
import { euros } from '../lib/format.js';
import { navegar } from '../router.js';
import { PedidoHoja, etiquetaEstado } from './paquetes-form.js';
import { diasTexto } from './bebe-comun.js';

const MAX_ENTREGADOS = 8;

function resumenArticulos(p) {
  const a = globalThis.NH.pedidos.articulos(p);
  if (a.length === 0) return '';
  const nombres = a.slice(0, 2).map((x) => x.nombre).join(', ');
  return a.length > 2 ? `${nombres} y ${a.length - 2} más` : nombres;
}

function Fila({ p, hoyIso, onAbrir, accion }) {
  const llega = p.llegadaEstimada ? `${diasTexto(globalThis.NH.util.daysBetween(hoyIso, p.llegadaEstimada))}` : '';
  const partes = [
    etiquetaEstado(p.estado),
    p.llegadaEstimada && !['entregado', 'devuelto', 'cancelado'].includes(String(p.estado).toLowerCase()) ? `llega ${llega}, ${fechaCorta(p.llegadaEstimada, hoyIso)}` : null,
    p.transportista || null,
    p.regalo ? `regalo${p.paraQuien ? ` para ${p.paraQuien}` : ''}` : null,
  ].filter(Boolean);
  return html`<li class="paquete">
    <button type="button" class="fila fila--boton" onClick=${() => onAbrir(p)}>
      <span class="fila__principal">
        <span class="fila__titulo">${p.tienda || 'Pedido'}${resumenArticulos(p) ? `: ${resumenArticulos(p)}` : ''}</span>
        <span class="fila__meta">${partes.join(', ')}</span>
        ${p.devolucionHasta && html`<span class="fila__meta">Devolución hasta el ${fechaCorta(p.devolucionHasta, hoyIso)}</span>`}
      </span>
      ${typeof p.importe === 'number' && html`<span class="num texto-2">${euros(p.importe)}</span>`}
    </button>
    ${p.seguimiento && html`<a class="btn btn--texto btn--icono" href=${p.seguimiento} target="_blank" rel="noopener" aria-label=${`Seguimiento de ${p.tienda || 'el pedido'}`}><${Icono} nombre="externo" tam=${18} /></a>`}
    ${accion}
  </li>`;
}

/** Paquetes: en camino, devoluciones abiertas y entregados. `?nuevo=1` abre el alta. */
export function Paquetes({ query }) {
  const pedidos = useTabla('Pedidos');
  const sync = useEstadoSync();
  const hoyIso = hoyMadrid();
  const [ed, setEd] = useState(null);
  const [verTodos, setVerTodos] = useState(false);

  useEffect(() => {
    if (query && query.get('nuevo') === '1') { setEd({}); navegar('/paquetes', { reemplazar: true }); }
  }, []);

  const grupos = useMemo(() => globalThis.NH.pedidos.clasificar(pedidos, hoyIso), [pedidos, hoyIso]);
  const fase = faseCarga(pedidos.length > 0, sync);
  const alta = html`<${Boton} tipo="primario" icono="plus" onClick=${() => setEd({})}>Nuevo pedido<//>`;

  let cuerpo;
  if (fase === 'cargando') cuerpo = html`<${Cargando} filas=${4} etiqueta="Cargando los pedidos" />`;
  else if (fase === 'error' || fase === 'sin_sesion') {
    cuerpo = html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
  } else if (fase === 'vacio') {
    cuerpo = html`<${Vacio} titulo="Aún no hay pedidos" texto="Apunta lo que esperas por mensajería: verás qué llega hoy, qué falta y hasta cuándo se puede devolver." accion=${alta} />`;
  } else {
    const entregados = verTodos ? grupos.entregados : grupos.entregados.slice(0, MAX_ENTREGADOS);
    cuerpo = html`
      <section class="bloque" aria-labelledby="paq-camino">
        <div class="bloque__cabecera"><h2 id="paq-camino">En camino</h2></div>
        ${grupos.enCamino.length === 0 ? html`<p class="texto-2">No hay nada en camino.</p>` : html`<ul class="filas">
          ${grupos.enCamino.map((p) => html`<${Fila} p=${p} hoyIso=${hoyIso} onAbrir=${setEd}
            accion=${html`<${Boton} tipo="texto" icono="check" aria-label=${`Marcar como entregado: ${p.tienda || 'pedido'}`}
              onClick=${() => cambiar('Pedidos', p.id, { estado: 'entregado' })}>Entregado<//>`} />`)}</ul>`}
      </section>
      <section class="bloque" aria-labelledby="paq-dev">
        <div class="bloque__cabecera"><h2 id="paq-dev">Devoluciones abiertas</h2></div>
        ${grupos.devoluciones.length === 0 ? html`<p class="texto-2">Ningún pedido tiene ahora plazo de devolución.</p>` : html`<ul class="filas">
          ${grupos.devoluciones.map((p) => html`<${Fila} p=${p} hoyIso=${hoyIso} onAbrir=${setEd}
            accion=${html`<${Boton} tipo="texto" icono="devolver" aria-label=${`Marcar como devuelto: ${p.tienda || 'pedido'}`}
              onClick=${() => cambiar('Pedidos', p.id, { estado: 'devuelto' })}>Devuelto<//>`} />`)}</ul>`}
      </section>
      <section class="bloque" aria-labelledby="paq-ent">
        <div class="bloque__cabecera"><h2 id="paq-ent">Entregados</h2></div>
        ${grupos.entregados.length === 0 ? html`<p class="texto-2">Todavía no hay pedidos entregados.</p>` : html`<ul class="filas">
          ${entregados.map((p) => html`<${Fila} p=${p} hoyIso=${hoyIso} onAbrir=${setEd} />`)}</ul>
          ${!verTodos && grupos.entregados.length > MAX_ENTREGADOS && html`<${Boton} tipo="texto" onClick=${() => setVerTodos(true)}>Ver los ${grupos.entregados.length} entregados<//>`}`}
      </section>`;
  }

  return html`
    <${Cabecera} titulo="Paquetes">${pedidos.length > 0 && alta}<//>
    ${cuerpo}
    <${PedidoHoja} pedido=${ed} hoyIso=${hoyIso} onCerrar=${() => setEd(null)} />`;
}
