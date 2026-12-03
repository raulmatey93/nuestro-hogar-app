import { html, useMemo } from '../vendor/standalone.module.js';
import { GraficoLineas } from '../ui/grafico-lineas.js';
import { piscinaNH, num, dec } from './piscina-datos.js';

const TEXTO_TENDENCIA = { sube: 'Va subiendo', baja: 'Va bajando', estable: 'Se mantiene estable' };

function puntos(lecturas, campo) {
  return lecturas.map((l) => ({ x: Date.parse(l.fecha), y: num(l[campo]) })).filter((p) => Number.isFinite(p.x) && p.y !== null);
}

function rangoTexto(r, unidad) {
  if (!r || (r.min === null && r.max === null)) return null;
  const u = unidad ? ` ${unidad}` : '';
  if (r.min !== null && r.max !== null) return `${dec(r.min)} a ${dec(r.max)}${u}`;
  return r.min !== null ? `desde ${dec(r.min)}${u}` : `hasta ${dec(r.max)}${u}`;
}

function Panel({ titulo, campo, lecturas, unidad, banda, referencia, tendencia, fuente, sinRango }) {
  const pts = useMemo(() => puntos(lecturas, campo), [lecturas, campo]);
  const texto = rangoTexto(banda, unidad);
  const resumen = `${titulo}: ${pts.length} lecturas${pts.length ? `, la última ${dec(pts[pts.length - 1].y)}${unidad ? ` ${unidad}` : ''}` : ''}${texto ? `. Rango objetivo ${texto}` : ''}${referencia ? `. Referencia ${dec(referencia.valor)} bar` : ''}.`;
  const ordenadas = [...pts].sort((a, b) => a.x - b.x);
  return html`<section class="bloque piscina-panel" aria-label=${titulo}>
    <${GraficoLineas} titulo=${titulo} series=${[{ nombre: titulo, destacada: true, puntos: ordenadas }]}
      banda=${banda && texto ? { ...banda, etiqueta: `Rango objetivo ${texto}` } : null}
      referencia=${referencia} formato=${(v) => dec(v)} unidad=${unidad} resumen=${resumen}
      vacio=${{ titulo: 'Aún no hay lecturas suficientes', texto: `Con dos lecturas con ${titulo.toLowerCase()} aparece la línea.` }} />
    ${tendencia && html`<p class="texto-2">${TEXTO_TENDENCIA[tendencia.direccion]} en las últimas ${tendencia.n} lecturas.</p>`}
    ${!tendencia && pts.length > 0 && pts.length < 3 && html`<p class="tenue pequeno">Las tendencias aparecen con tres lecturas o más.</p>`}
    ${sinRango && html`<p class="tenue pequeno">Sin rango objetivo: defínelo en los ajustes de la piscina, con su fuente.</p>`}
    ${fuente && html`<p class="tenue pequeno">Fuente del rango: ${fuente}</p>`}
  </section>`;
}

/** Cloro, pH, alcalinidad y presión en paneles separados, con banda objetivo y referencia. */
export function Graficos({ lecturas, ajustes, estado }) {
  const P = piscinaNH();
  const r = ajustes.rangos;
  const tend = (c) => P.tendencia(lecturas, c);
  const sin = (x) => x.min === null && x.max === null;
  return html`<div class="piscina-paneles">
    <${Panel} titulo="Cloro libre" campo="cloroLibre" unidad="mg/L" lecturas=${lecturas} banda=${r.cloroLibre}
      tendencia=${tend('cloroLibre')} fuente=${r.cloroLibre.fuente} sinRango=${sin(r.cloroLibre)} />
    <${Panel} titulo="pH" campo="ph" unidad="" lecturas=${lecturas} banda=${r.ph}
      tendencia=${tend('ph')} fuente=${r.ph.fuente} sinRango=${sin(r.ph)} />
    <${Panel} titulo="Alcalinidad" campo="alcalinidad" unidad="mg/L" lecturas=${lecturas} banda=${r.alcalinidad}
      tendencia=${tend('alcalinidad')} fuente=${r.alcalinidad.fuente} sinRango=${sin(r.alcalinidad)} />
    <${Panel} titulo="Presión del filtro" campo="presion" unidad="bar" lecturas=${lecturas}
      referencia=${{ valor: estado.referencia.valor, etiqueta: `Referencia ${dec(estado.referencia.valor)} bar` }}
      tendencia=${tend('presion')} />
  </div>`;
}
