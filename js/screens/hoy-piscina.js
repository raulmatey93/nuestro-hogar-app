import { html } from '../vendor/standalone.module.js';
import { usePiscina, piscinaNH, dec, textoDias } from './piscina-datos.js';

// Tarjeta de Hoy: modo, última lectura, presión frente a la referencia y si toca medir.
// Nada que decir (sin ajustes ni lecturas) → no se pinta.
export function TarjetaPiscina({ hoyIso }) {
  const datos = usePiscina(hoyIso);
  if (!piscinaNH() || !datos.estado) return null;
  const e = datos.estado;
  if (!datos.hayAjustes && e.ultimaFecha === null) return null;

  const pr = e.presion;
  return html`<section class="bloque" aria-labelledby="hoy-piscina">
    <div class="bloque__cabecera">
      <h2 id="hoy-piscina">Piscina</h2>
      <a class="btn btn--texto" href="#/piscina">Abrir</a>
    </div>
    <p class="texto-2">${e.modo === 'temporada' ? 'Temporada de baño' : 'Modo invierno'}.
      ${e.ultimaFecha === null ? ' Todavía no hay lecturas.' : ` Última lectura ${textoDias(e.diasDesdeUltima)}.`}</p>
    ${pr && html`<p class="num">Presión ${dec(pr.valor)} bar, referencia ${dec(pr.referencia.valor)}
      ${pr.nivel === 'normal' ? '' : html`<span class="marca-urgente">${pr.nivel === 'atento' ? 'atento' : 'revisar filtro'}</span>`}</p>`}
    ${e.proxima.toca && html`<p class="nota"><span>Toca medir el agua.</span> <a href="#/piscina?nuevo=1">Apuntar lectura</a></p>`}
  </section>`;
}
