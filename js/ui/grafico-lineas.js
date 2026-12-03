import { html } from '../vendor/standalone.module.js';
import { fechaCorta } from '../lib/dates.js';
import { numero } from '../lib/format.js';

// Líneas en SVG propio, con banda objetivo y línea de referencia opcionales.
// Una serie destacada en verde y el resto en neutro. Sin doble eje: un gráfico, una magnitud.
const W = 320;
const H = 168;
const M = { izq: 38, der: 12, arriba: 12, abajo: 24 };

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const diaDe = (ms) => new Date(ms).toISOString().slice(0, 10);
const fechaX = (ms) => fechaCorta(diaDe(ms), diaDe(Date.now()));

/**
 * series: [{ nombre, destacada?, puntos: [{ x: ms, y: número }] }]
 * banda: { min, max, etiqueta } (cualquiera de los dos puede ser null) · referencia: { valor, etiqueta }
 * formato(y) → texto de un valor · unidad: texto que acompaña al valor en la tabla
 * resumen: frase para lectores de pantalla · vacio: { titulo, texto } si hay menos de `minPuntos` puntos
 */
export function GraficoLineas({ titulo, series, banda, referencia, formato = numero, unidad = '', resumen, vacio, minPuntos = 2 }) {
  const limpias = (series || []).map((s) => ({
    ...s,
    puntos: (s.puntos || []).filter((p) => num(p.x) !== null && num(p.y) !== null).sort((a, b) => a.x - b.x),
  }));
  const mayor = Math.max(0, ...limpias.map((s) => s.puntos.length));
  if (mayor < minPuntos) {
    const v = vacio || { titulo: 'Aún no hay datos suficientes', texto: `Hacen falta al menos ${minPuntos} lecturas para dibujar la línea.` };
    return html`<div class="lineas lineas--vacio"><h3 class="lineas__titulo">${titulo}</h3>
      <div class="vacio"><h4>${v.titulo}</h4>${v.texto && html`<p>${v.texto}</p>`}</div></div>`;
  }

  const todas = limpias.flatMap((s) => s.puntos);
  const xs = todas.map((p) => p.x);
  let x0 = Math.min(...xs);
  let x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= 43200000; x1 += 43200000; }

  const ys = todas.map((p) => p.y);
  if (banda && num(banda.min) !== null) ys.push(banda.min);
  if (banda && num(banda.max) !== null) ys.push(banda.max);
  if (referencia && num(referencia.valor) !== null) ys.push(referencia.valor);
  let y0 = Math.min(...ys);
  let y1 = Math.max(...ys);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const holgura = (y1 - y0) * 0.1;
  y0 -= holgura;
  y1 += holgura;

  const px = (x) => M.izq + ((x - x0) / (x1 - x0)) * (W - M.izq - M.der);
  const py = (y) => M.arriba + (1 - (y - y0) / (y1 - y0)) * (H - M.arriba - M.abajo);
  const marcasY = [y0 + holgura, (y0 + y1) / 2, y1 - holgura];

  const trazo = (s) => s.puntos.map((p, i) => `${i ? 'L' : 'M'}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join(' ');
  const bMin = banda && num(banda.min) !== null ? banda.min : null;
  const bMax = banda && num(banda.max) !== null ? banda.max : null;
  const bTop = py(bMax !== null ? Math.min(bMax, y1) : y1);
  const bBot = py(bMin !== null ? Math.max(bMin, y0) : y0);

  // Tabla equivalente: una fila por instante, una columna por serie.
  const instantes = [...new Set(xs)].sort((a, b) => a - b);
  const valor = (s, x) => { const p = s.puntos.find((q) => q.x === x); return p ? `${formato(p.y)}${unidad ? ` ${unidad}` : ''}` : ''; };

  const aria = resumen || `${titulo}: ${limpias.map((s) => `${s.nombre || 'serie'} con ${s.puntos.length} puntos`).join(', ')}.`;

  return html`<figure class="lineas">
    <figcaption class="lineas__titulo">${titulo}</figcaption>
    <svg class="lineas__svg" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${aria}>
      ${(bMin !== null || bMax !== null) && html`<rect class="lineas__banda" x=${M.izq} y=${Math.min(bTop, bBot)} width=${W - M.izq - M.der} height=${Math.abs(bBot - bTop)} />`}
      ${marcasY.map((y) => html`<g>
        <line class="lineas__rejilla" x1=${M.izq} x2=${W - M.der} y1=${py(y)} y2=${py(y)} />
        <text class="lineas__eje" x=${M.izq - 4} y=${py(y) + 3} text-anchor="end">${formato(Math.round(y * 100) / 100)}</text>
      </g>`)}
      ${referencia && num(referencia.valor) !== null && html`<line class="lineas__ref" x1=${M.izq} x2=${W - M.der} y1=${py(referencia.valor)} y2=${py(referencia.valor)} />`}
      ${limpias.map((s) => html`<g>
        <path class=${'lineas__linea' + (s.destacada ? ' lineas__linea--destacada' : '')} d=${trazo(s)} />
        ${s.puntos.length <= 40 && s.puntos.map((p) => html`<circle class=${'lineas__punto' + (s.destacada ? ' lineas__punto--destacado' : '')} cx=${px(p.x)} cy=${py(p.y)} r="2.5" />`)}
      </g>`)}
      <text class="lineas__eje" x=${M.izq} y=${H - 6} text-anchor="start">${fechaX(Math.min(...xs))}</text>
      <text class="lineas__eje" x=${W - M.der} y=${H - 6} text-anchor="end">${fechaX(Math.max(...xs))}</text>
    </svg>
    <p class="lineas__leyenda">
      ${limpias.length > 1 && limpias.map((s) => html`<span class=${'lineas__clave' + (s.destacada ? ' lineas__clave--destacada' : '')}>${s.nombre}</span>`)}
      ${(bMin !== null || bMax !== null) && html`<span class="lineas__clave lineas__clave--banda">${(banda && banda.etiqueta) || 'Rango objetivo'}</span>`}
      ${referencia && num(referencia.valor) !== null && html`<span class="lineas__clave lineas__clave--ref">${referencia.etiqueta || 'Referencia'}</span>`}
    </p>
    <details class="lineas__datos">
      <summary>Ver los datos</summary>
      <table>
        <thead><tr><th scope="col">Fecha</th>${limpias.map((s) => html`<th scope="col">${s.nombre || 'Valor'}</th>`)}</tr></thead>
        <tbody>${instantes.map((x) => html`<tr><th scope="row">${fechaX(x)}</th>${limpias.map((s) => html`<td class="num">${valor(s, x)}</td>`)}</tr>`)}</tbody>
      </table>
    </details>
  </figure>`;
}
