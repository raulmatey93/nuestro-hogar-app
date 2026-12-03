import { html, useEffect, useState } from '../vendor/standalone.module.js';
import { Cabecera } from '../ui/shell.js';
import { Boton } from '../ui/controls.js';
import { navegar } from '../router.js';
import { useDatosDinero } from './dinero-comun.js';
import { HojaMovimiento } from './dinero-gasto.js';
import { Resumen } from './dinero-resumen.js';
import { Movimientos } from './dinero-movimientos.js';
import { Facturas } from './dinero-facturas.js';
import { Servicios } from './dinero-servicios.js';

const PESTANAS = [
  { clave: undefined, etiqueta: 'Resumen', ruta: '/dinero' },
  { clave: 'movimientos', etiqueta: 'Movimientos', ruta: '/dinero/movimientos' },
  { clave: 'facturas', etiqueta: 'Facturas', ruta: '/dinero/facturas' },
  { clave: 'servicios', etiqueta: 'Servicios', ruta: '/dinero/servicios' },
];

/** Pantalla Dinero: pestañas Resumen, Movimientos, Facturas y Servicios. `?nuevo=gasto` abre el alta rápida desde cualquiera. */
export function Dinero({ partes = [], query }) {
  const datos = useDatosDinero();
  const [hoja, setHoja] = useState({ abierta: false, movimiento: null });
  const actual = PESTANAS.find((p) => p.clave === partes[1]) || PESTANAS[0];
  const pedido = !!query && query.get('nuevo') === 'gasto';

  useEffect(() => {
    if (!pedido) return;
    setHoja({ abierta: true, movimiento: null });
    navegar(actual.ruta, { reemplazar: true });
  }, [pedido]);

  const apuntar = () => setHoja({ abierta: true, movimiento: null });
  const editar = (m) => setHoja({ abierta: true, movimiento: m });
  const cerrar = () => setHoja((h) => ({ ...h, abierta: false }));

  return html`
    <${Cabecera} titulo="Dinero">
      <${Boton} tipo="primario" icono="plus" onClick=${apuntar}>Apuntar gasto<//>
    <//>
    <nav class="pestanas" aria-label="Dinero">
      ${PESTANAS.map((p) => html`<a class="pestana" href=${'#' + p.ruta} aria-current=${p === actual ? 'page' : null}>${p.etiqueta}</a>`)}
    </nav>
    ${actual.clave === 'movimientos' ? html`<${Movimientos} datos=${datos} onApuntar=${apuntar} onEditar=${editar} />`
      : actual.clave === 'facturas' ? html`<${Facturas} datos=${datos} />`
      : actual.clave === 'servicios' ? html`<${Servicios} datos=${datos} />`
      : html`<${Resumen} datos=${datos} onApuntar=${apuntar} />`}
    <${HojaMovimiento} abierta=${hoja.abierta} movimiento=${hoja.movimiento} categorias=${datos.categorias} personas=${datos.personas} onCerrar=${cerrar} />`;
}
