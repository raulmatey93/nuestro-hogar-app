import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton } from '../ui/controls.js';
import { Cabecera } from '../ui/shell.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { hoyMadrid, fechaCorta } from '../lib/dates.js';
import { euros } from '../lib/format.js';
import { navegar } from '../router.js';
import { RepostajeHoja } from './gasolina-form.js';
import { mesLargo, capitaliza } from './dinero-comun.js';

const fmtLitros = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPrecio = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const NBSP = ' ';
const litrosTexto = (n) => `${fmtLitros.format(n)}${NBSP}L`;
const precioTexto = (n) => `${fmtPrecio.format(n)}${NBSP}€/L`;

function Fila({ r, hoyIso, onAbrir }) {
  const partes = [
    r.fecha ? fechaCorta(r.fecha, hoyIso) : null,
    r.combustible || null,
    typeof r.litros === 'number' ? litrosTexto(r.litros) : null,
    typeof r.precioLitro === 'number' ? precioTexto(r.precioLitro) : null,
    typeof r.descuento === 'number' && r.descuento > 0 ? `descuento ${euros(r.descuento)}` : null,
    r.origen === 'correo' ? 'del correo' : null,
  ].filter(Boolean);
  const pagado = typeof r.total === 'number' ? r.total : r.importe;
  return html`<li>
    <button type="button" class="fila fila--boton" onClick=${() => onAbrir(r)}>
      <span class="fila__principal">
        <span class="fila__titulo">${r.estacion || r.marca || 'Repostaje'}</span>
        <span class="fila__meta">${partes.join(', ')}</span>
      </span>
      <span class="num texto-2">${euros(pagado)}</span>
    </button>
  </li>`;
}

/** Lo repostado en un mes: cuánto, litros, precio medio y la lista. */
function Mes({ repostajes, hoyIso, onAbrir }) {
  const NH = globalThis.NH;
  const mesActual = hoyIso.slice(0, 7);
  const [mes, setMes] = useState(mesActual);
  const r = useMemo(() => NH.gasolina.resumenMes(repostajes, mes), [repostajes, mes]);
  const mesPrevio = NH.dinero.sumarMes(mes, -1);
  const previo = useMemo(() => NH.gasolina.resumenMes(repostajes, mesPrevio), [repostajes, mesPrevio]);
  const nombrePrevio = mesLargo(mesPrevio).replace(` de ${mes.slice(0, 4)}`, '');
  const dif = Math.round((r.total - previo.total) * 100) / 100;

  return html`<section class="bloque" aria-labelledby="gas-mes">
    <div class="paq-mes">
      <${Boton} tipo="texto" icono="atras" etiqueta="Mes anterior" onClick=${() => setMes(mesPrevio)} />
      <h2 id="gas-mes">${capitaliza(mesLargo(mes))}</h2>
      <${Boton} tipo="texto" icono="flecha" etiqueta="Mes siguiente" disabled=${mes >= mesActual} onClick=${() => setMes(NH.dinero.sumarMes(mes, 1))} />
    </div>
    <div class="cifras">
      <p class="cifra"><span class="cifra__valor num">${euros(r.total)}</span><span class="cifra__etiqueta">Gastado</span></p>
      ${r.litros > 0 && html`<p class="cifra"><span class="cifra__valor num">${fmtLitros.format(r.litros)}</span><span class="cifra__etiqueta">Litros</span></p>`}
      ${r.precioMedio !== null && html`<p class="cifra"><span class="cifra__valor num">${fmtPrecio.format(r.precioMedio)}</span><span class="cifra__etiqueta">Precio medio, €/L</span></p>`}
    </div>
    ${previo.n > 0 && html`<p class="texto-2">${dif === 0 ? `Lo mismo que en ${nombrePrevio}.` : `${euros(Math.abs(dif))} ${dif > 0 ? 'más' : 'menos'} que en ${nombrePrevio}.`}</p>`}
    ${r.n === 0
      ? html`<p class="texto-2">No hay repostajes apuntados en ${mesLargo(mes)}.</p>`
      : html`<ul class="filas">${r.repostajes.map((x) => html`<${Fila} key=${x.id} r=${x} hoyIso=${hoyIso} onAbrir=${onAbrir} />`)}</ul>`}
  </section>`;
}

/** Gasolina: gasto del mes, litros y precio medio, y alta de repostajes. `?nuevo=1` abre el alta. */
export function Gasolina({ query }) {
  const repostajes = useTabla('Repostajes');
  const sync = useEstadoSync();
  const hoyIso = hoyMadrid();
  const [ed, setEd] = useState(null);

  useEffect(() => {
    if (query && query.get('nuevo') === '1') { setEd({}); navegar('/gasolina', { reemplazar: true }); }
  }, []);

  const fase = faseCarga(repostajes.length > 0, sync);
  const alta = html`<${Boton} tipo="primario" icono="plus" onClick=${() => setEd({})}>Apuntar repostaje<//>`;

  let cuerpo;
  if (fase === 'cargando') cuerpo = html`<${Cargando} filas=${4} etiqueta="Cargando los repostajes" />`;
  else if (fase === 'error' || fase === 'sin_sesion') {
    cuerpo = html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
  } else if (fase === 'vacio') {
    cuerpo = html`<${Vacio} titulo="Aún no hay repostajes" texto="Los tickets de Petroprix llegan solos desde el correo. También puedes subir el PDF o una foto del ticket, o apuntar el repostaje a mano." accion=${alta} />`;
  } else {
    cuerpo = html`<${Mes} repostajes=${repostajes} hoyIso=${hoyIso} onAbrir=${setEd} />`;
  }

  return html`
    <${Cabecera} titulo="Gasolina">${repostajes.length > 0 && alta}<//>
    ${cuerpo}
    <${RepostajeHoja} repostaje=${ed} hoyIso=${hoyIso} repostajes=${repostajes} onCerrar=${() => setEd(null)} />`;
}
