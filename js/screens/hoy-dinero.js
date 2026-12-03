import { html, useMemo } from '../vendor/standalone.module.js';
import { useTabla } from '../store.js';
import { fechaCorta } from '../lib/dates.js';
import { euros } from '../lib/format.js';
import { BarraPresupuesto } from './dinero-resumen.js';

/** Tarjeta de Hoy: gasto del mes frente al presupuesto y el próximo cargo. Nada si no hay movimientos ni presupuesto. */
export function TarjetaDinero({ hoyIso }) {
  const movimientos = useTabla('Movimientos');
  const categorias = useTabla('Categorias');
  const servicios = useTabla('Servicios');
  const facturas = useTabla('Facturas');
  const mes = (hoyIso || '').slice(0, 7);

  const datos = useMemo(() => {
    const NH = globalThis.NH;
    if (!mes || !NH || !NH.dinero) return null;
    const resumen = NH.dinero.resumenMes(movimientos, categorias, mes);
    if (movimientos.length === 0 && resumen.presupuesto === null) return null;
    return { resumen, proximo: NH.dinero.proximos30(servicios, facturas, hoyIso)[0] || null };
  }, [movimientos, categorias, servicios, facturas, hoyIso, mes]);

  if (!datos) return null;
  const { resumen, proximo } = datos;
  return html`<section class="bloque" aria-labelledby="hoy-dinero">
    <div class="bloque__cabecera"><h2 id="hoy-dinero">Dinero este mes</h2><a class="btn btn--texto" href="#/dinero">Ver</a></div>
    <div class="cifras">
      <p class="cifra"><span class="cifra__valor num">${euros(resumen.gasto)}</span>
        <span class="cifra__etiqueta">${resumen.presupuesto !== null ? `gastado de ${euros(resumen.presupuesto)}` : 'gastado'}</span></p>
    </div>
    ${resumen.presupuesto !== null && html`<${BarraPresupuesto} gastado=${resumen.gasto} presupuesto=${resumen.presupuesto} etiqueta="Gasto del mes frente al presupuesto" />
      <p class=${'dinero-estado' + (resumen.restante < 0 ? ' dinero-estado--pasado' : '')}>${resumen.restante >= 0
        ? `Quedan ${euros(resumen.restante)}.` : `Te has pasado ${euros(-resumen.restante)}.`}</p>`}
    ${proximo && html`<p class="texto-2">Próximo cargo: ${proximo.nombre}, ${fechaCorta(proximo.fecha, hoyIso)}${proximo.importe !== null ? `, ${euros(proximo.importe)}` : ''}.</p>`}
  </section>`;
}
