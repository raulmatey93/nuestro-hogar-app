import { html } from '../vendor/standalone.module.js';
import { Vacio } from './states.js';
import { numero } from '../lib/format.js';

const ANCHO = 360;
const ALTO = 168;
const ARRIBA = 24;
const ABAJO = 26;
const LADOS = 6;

/**
 * Barras SVG sobre una sola serie, siempre desde cero y sin doble eje.
 * datos: [{ etiqueta, valor, parcial?, texto? }] (valor null = sin dato; parcial = dato incompleto, trazo discontinuo).
 * El destacado va en verde y el resto en neutro. `resumen` es el texto del aria-label; la tabla oculta repite los valores.
 * Con menos de `minimo` barras con valor, muestra `vacio` ({ titulo, texto }) en lugar de un gráfico que no dice nada.
 */
export function GraficoBarras({ datos, titulo, resumen, formato = numero, destacado = -1, minimo = 1, vacio, nota, unidad = '' }) {
  const conValor = datos.filter((d) => typeof d.valor === 'number' && d.valor > 0);
  if (conValor.length < minimo) {
    return html`<${Vacio} titulo=${(vacio && vacio.titulo) || 'Todavía no hay datos'} texto=${vacio && vacio.texto} />`;
  }
  const max = Math.max(...conValor.map((d) => d.valor));
  const hueco = (ANCHO - LADOS * 2) / datos.length;
  const grueso = Math.min(hueco * 0.62, 34);
  const base = ALTO - ABAJO;
  const util = base - ARRIBA;
  const x = (i) => LADOS + hueco * i + (hueco - grueso) / 2;
  const alto = (v) => (typeof v === 'number' && v > 0 ? Math.max(1.5, (v / max) * util) : 0);
  const valorDe = (d) => (typeof d.valor === 'number' ? `${formato(d.valor)}${unidad}` : 'sin datos');

  return html`<figure class="grafico">
    ${titulo && html`<figcaption class="grafico__titulo">${titulo}</figcaption>`}
    <svg class="grafico__svg" viewBox=${`0 0 ${ANCHO} ${ALTO}`} role="img" aria-label=${resumen}>
      <line class="grafico__guia" x1=${LADOS} x2=${ANCHO - LADOS} y1=${ARRIBA} y2=${ARRIBA} />
      <text class="grafico__texto" x=${LADOS} y=${ARRIBA - 6}>${formato(max)}${unidad}</text>
      <line class="grafico__base" x1=${LADOS} x2=${ANCHO - LADOS} y1=${base} y2=${base} />
      ${datos.map((d, i) => {
        const h = alto(d.valor);
        const clase = ['grafico__barra', i === destacado && 'grafico__barra--acento', d.parcial && 'grafico__barra--parcial'].filter(Boolean).join(' ');
        return html`<g>
          ${h > 0 && html`<rect class=${clase} x=${x(i)} y=${base - h} width=${grueso} height=${h} rx="1.5" />`}
          ${i === destacado && h > 0 && html`<text class="grafico__valor" x=${x(i) + grueso / 2} y=${Math.max(base - h - 5, 11)} text-anchor="middle">${formato(d.valor)}${unidad}</text>`}
          <text class=${'grafico__texto' + (i === destacado ? ' grafico__texto--fuerte' : '')} x=${x(i) + grueso / 2} y=${ALTO - 8} text-anchor="middle">${d.etiqueta}</text>
        </g>`;
      })}
    </svg>
    ${nota && html`<p class="grafico__nota">${nota}</p>`}
    <table class="grafico__tabla">
      <caption>${titulo || resumen}</caption>
      <thead><tr><th scope="col">Periodo</th><th scope="col">Valor</th></tr></thead>
      <tbody>${datos.map((d) => html`<tr><th scope="row">${d.texto || d.etiqueta}</th><td>${valorDe(d)}${d.parcial ? ' (incompleto)' : ''}</td></tr>`)}</tbody>
    </table>
  </figure>`;
}
