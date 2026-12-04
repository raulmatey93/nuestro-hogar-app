import { html } from '../vendor/standalone.module.js';
import { Cabecera } from '../ui/shell.js';
import { Icono } from '../ui/icons.js';

export const SECCIONES_MAS = [
  { ruta: '/dinero', etiqueta: 'Dinero', texto: 'Resumen del mes, movimientos, facturas y servicios', icono: 'cartera' },
  { ruta: '/casa', etiqueta: 'Casa y ventilación', texto: 'Humedad, aparatos, revisiones y averías', icono: 'casa' },
  { ruta: '/piscina', etiqueta: 'Piscina', texto: 'Lecturas, presión del filtro y dosis', icono: 'piscina' },
  { ruta: '/paquetes', etiqueta: 'Paquetes', texto: 'Compras del mes, lo que está en camino y devoluciones', icono: 'paquete' },
  { ruta: '/gasolina', etiqueta: 'Gasolina', texto: 'Gasto del mes, litros y precio medio', icono: 'gasolina' },
  { ruta: '/documentos', etiqueta: 'Documentos', texto: 'Índice, etiquetas y vencimientos', icono: 'documento' },
  { ruta: '/ajustes', etiqueta: 'Ajustes', texto: 'Personas, ubicación, correo y dispositivos', icono: 'ajustes' },
];

/** Más: el resto de secciones, una por fila. */
export function Mas() {
  return html`<${Cabecera} titulo="Más" />
    <ul class="filas mas">
      ${SECCIONES_MAS.map((s) => html`<li>
        <a class="fila fila--boton" href=${'#' + s.ruta}>
          <span class="mas__icono"><${Icono} nombre=${s.icono} tam=${22} /></span>
          <span class="fila__principal">
            <span class="fila__titulo">${s.etiqueta}</span>
            <span class="fila__meta">${s.texto}</span>
          </span>
          <${Icono} nombre="flecha" tam=${18} />
        </a>
      </li>`)}
    </ul>`;
}
