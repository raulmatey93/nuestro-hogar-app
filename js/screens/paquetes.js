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
import { PedidoHoja, etiquetaEstado, enlaceDe } from './paquetes-form.js';
import { diasTexto } from './bebe-comun.js';
import { mesLargo, capitaliza } from './dinero-comun.js';

const MAX_COMPRAS = 8;

/** «Cargador USB-C, Funda y 2 más». Cuenta también los «Y 2 productos más.» que deja el correo de la tienda en las notas. */
function resumenArticulos(p) {
  const a = globalThis.NH.pedidos.articulos(p);
  if (a.length === 0) return '';
  const nota = /(?:^|\n)Y (\d+) productos? más\./.exec(String(p.notas || ''));
  const resto = a.length - Math.min(a.length, 2) + (nota ? Number(nota[1]) : 0);
  const nombres = a.slice(0, 2).map((x) => x.nombre).join(', ');
  return resto > 0 ? `${nombres} y ${resto} más` : nombres;
}

function Fila({ p, hoyIso, onAbrir, accion, conFecha }) {
  const llega = p.llegadaEstimada ? `${diasTexto(globalThis.NH.util.daysBetween(hoyIso, p.llegadaEstimada))}` : '';
  const dia = conFecha ? globalThis.NH.pedidos.diaPedido(p) : '';
  const enlace = enlaceDe(p);
  const atrasado = globalThis.NH.pedidos.atrasado(p, hoyIso);
  const partes = [
    dia ? fechaCorta(dia, hoyIso) : null,
    atrasado ? `debió de llegar el ${fechaCorta(p.llegadaEstimada, hoyIso)}` : etiquetaEstado(p.estado),
    !atrasado && p.llegadaEstimada && !['entregado', 'devuelto', 'cancelado'].includes(String(p.estado).toLowerCase()) ? `llega ${llega}, ${fechaCorta(p.llegadaEstimada, hoyIso)}` : null,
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
    ${enlace && html`<a class="btn btn--texto btn--icono" href=${enlace} target="_blank" rel="noopener noreferrer" aria-label=${`Abrir el pedido en ${p.tienda || 'la tienda'}`}><${Icono} nombre="externo" tam=${18} /></a>`}
    ${accion}
  </li>`;
}

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Lo comprado en un mes: cuánto, en qué tienda y la lista de pedidos con sus artículos. */
function Mes({ pedidos, hoyIso, porLlegar, onAbrir }) {
  const NH = globalThis.NH;
  const mesActual = hoyIso.slice(0, 7);
  const [mes, setMes] = useState(mesActual);
  const [todas, setTodas] = useState(false);
  const r = useMemo(() => NH.pedidos.gastoMes(pedidos, mes), [pedidos, mes]);
  const activos = r.pedidos.length - r.cancelados;
  // «Gastado en Amazon» solo si todo lo del mes (sin contar lo cancelado) es de esa tienda.
  const tiendas = new Set(r.pedidos.filter((p) => String(p.estado).toLowerCase() !== 'cancelado').map((p) => String(p.tienda || '').trim().toLowerCase()));
  const unaTienda = r.porTienda.length === 1 && tiendas.size === 1 ? r.porTienda[0].tienda : '';
  const visibles = todas ? r.pedidos : r.pedidos.slice(0, MAX_COMPRAS);
  const fuera = [
    r.sinImporte ? plural(r.sinImporte, 'pedido sin importe', 'pedidos sin importe') : '',
    r.cancelados ? plural(r.cancelados, 'pedido cancelado', 'pedidos cancelados') : '',
    r.devuelto > 0 ? `${euros(r.devuelto)} devueltos` : '',
  ].filter(Boolean);
  const fueraTexto = fuera.length > 1 ? `${fuera.slice(0, -1).join(', ')} y ${fuera[fuera.length - 1]}` : fuera[0];
  const cambiarMes = (n) => { setMes(NH.dinero.sumarMes(mes, n)); setTodas(false); };

  return html`<section class="bloque" aria-labelledby="paq-mes">
    <div class="paq-mes">
      <${Boton} tipo="texto" icono="atras" etiqueta="Mes anterior" onClick=${() => cambiarMes(-1)} />
      <h2 id="paq-mes">${capitaliza(mesLargo(mes))}</h2>
      <${Boton} tipo="texto" icono="flecha" etiqueta="Mes siguiente" disabled=${mes >= mesActual} onClick=${() => cambiarMes(1)} />
    </div>
    <div class="cifras">
      <p class="cifra"><span class="cifra__valor num">${euros(r.total)}</span><span class="cifra__etiqueta">${unaTienda ? `Gastado en ${unaTienda}` : 'Gastado'}</span></p>
      <p class="cifra"><span class="cifra__valor num">${activos}</span><span class="cifra__etiqueta">${activos === 1 ? 'Pedido' : 'Pedidos'}</span></p>
      ${mes === mesActual && html`<p class="cifra"><span class="cifra__valor num">${porLlegar}</span><span class="cifra__etiqueta">Por llegar</span></p>`}
    </div>
    ${r.porTienda.length > 1 && html`<ul class="filas" aria-label=${`Gasto por tienda en ${mesLargo(mes)}`}>
      ${r.porTienda.map((t) => html`<li class="fila" key=${t.tienda}>
        <span class="fila__principal"><span class="fila__titulo">${t.tienda}</span><span class="fila__meta">${plural(t.pedidos, 'pedido', 'pedidos')}</span></span>
        <span class="num">${euros(t.total)}</span>
      </li>`)}</ul>`}
    ${fueraTexto && html`<p class="texto-2">Fuera de la cuenta: ${fueraTexto}.</p>`}
    ${r.pedidos.length === 0 ? html`<p class="texto-2">No hay compras apuntadas en ${mesLargo(mes)}.</p>` : html`
      <h3 class="paq-mes__lista">Qué se ha comprado</h3>
      <ul class="filas">${visibles.map((p) => html`<${Fila} key=${p.id} p=${p} hoyIso=${hoyIso} onAbrir=${onAbrir} conFecha=${true} />`)}</ul>
      ${!todas && r.pedidos.length > MAX_COMPRAS && html`<${Boton} tipo="texto" onClick=${() => setTodas(true)}>Ver las ${r.pedidos.length} compras<//>`}`}
  </section>`;
}

/** Paquetes: lo que está en camino, lo comprado cada mes y las devoluciones abiertas. `?nuevo=1` abre el alta. */
export function Paquetes({ query }) {
  const pedidos = useTabla('Pedidos');
  const sync = useEstadoSync();
  const hoyIso = hoyMadrid();
  const [ed, setEd] = useState(null);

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
    cuerpo = html`<${Vacio} titulo="Aún no hay pedidos" texto="Los pedidos de Amazon llegan solos desde el correo. Lo demás, apúntalo: verás qué llega hoy, cuánto has gastado en el mes y hasta cuándo se puede devolver." accion=${alta} />`;
  } else {
    cuerpo = html`
      <section class="bloque" aria-labelledby="paq-camino">
        <div class="bloque__cabecera"><h2 id="paq-camino">En camino</h2></div>
        ${grupos.enCamino.length === 0 ? html`<p class="texto-2">No hay nada en camino.</p>` : html`<ul class="filas">
          ${grupos.enCamino.map((p) => html`<${Fila} key=${p.id} p=${p} hoyIso=${hoyIso} onAbrir=${setEd}
            accion=${html`<${Boton} tipo="texto" icono="check" aria-label=${`Marcar como entregado: ${p.tienda || 'pedido'}`}
              onClick=${() => cambiar('Pedidos', p.id, { estado: 'entregado' })}>Entregado<//>`} />`)}</ul>`}
      </section>
      <${Mes} pedidos=${pedidos} hoyIso=${hoyIso} porLlegar=${grupos.enCamino.length} onAbrir=${setEd} />
      ${grupos.devoluciones.length > 0 && html`<section class="bloque" aria-labelledby="paq-dev">
        <div class="bloque__cabecera"><h2 id="paq-dev">Devoluciones abiertas</h2></div>
        <ul class="filas">
          ${grupos.devoluciones.map((p) => html`<${Fila} key=${p.id} p=${p} hoyIso=${hoyIso} onAbrir=${setEd}
            accion=${html`<${Boton} tipo="texto" icono="devolver" aria-label=${`Marcar como devuelto: ${p.tienda || 'pedido'}`}
              onClick=${() => cambiar('Pedidos', p.id, { estado: 'devuelto' })}>Devuelto<//>`} />`)}</ul>
      </section>`}`;
  }

  return html`
    <${Cabecera} titulo="Paquetes">${pedidos.length > 0 && alta}<//>
    ${cuerpo}
    <${PedidoHoja} pedido=${ed} hoyIso=${hoyIso} onCerrar=${() => setEd(null)} />`;
}
