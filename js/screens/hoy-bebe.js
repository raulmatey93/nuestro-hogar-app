// F7b · tarjeta de Hoy: edad del bebé, próxima vacuna y tallas vigentes. null si no hay bebé con fecha de nacimiento.
import { html, useMemo } from '../vendor/standalone.module.js';
import { useTabla } from '../store.js';
import { fechaCorta } from '../lib/dates.js';

const TALLAS = [['ropa', 'Ropa'], ['pañal', 'Pañal'], ['calzado', 'Calzado']];

export function TarjetaBebe({ hoyIso }) {
  const personas = useTabla('Personas');
  const vacunas = useTabla('Vacunas');
  const tallas = useTabla('Tallas');
  const d = useMemo(() => {
    const NH = globalThis.NH;
    const bebe = NH.bebe.bebe(personas);
    if (!bebe || !bebe.nacimiento) return null;
    const edad = NH.bebe.edad(bebe.nacimiento, hoyIso);
    if (!edad) return null;
    return {
      edad, proxima: NH.bebe.pendientes(vacunas).filter((v) => v.fechaPrevista && v.fechaPrevista >= hoyIso)[0] || null,
      tallas: TALLAS.map(([clave, etiqueta]) => ({ etiqueta, t: NH.bebe.tallaVigente(tallas, clave, hoyIso) })).filter((x) => x.t),
    };
  }, [personas, vacunas, tallas, hoyIso]);
  if (!d) return null;

  return html`<section class="bloque" aria-labelledby="hoy-bebe">
    <div class="bloque__cabecera">
      <h2 id="hoy-bebe">Bebé, ${d.edad.texto}</h2>
      <a class="btn btn--texto" href="#/bebe">Abrir</a>
    </div>
    ${d.proxima && html`<p class="texto-2">Próxima vacuna: ${d.proxima.nombre}${d.proxima.dosis ? `, ${d.proxima.dosis}` : ''}, prevista el ${fechaCorta(d.proxima.fechaPrevista, hoyIso)}.</p>`}
    ${d.tallas.length > 0 && html`<div class="cifras">
      ${d.tallas.map((x) => html`<p class="cifra"><span class="cifra__valor num">${x.t.valor}</span><span class="cifra__etiqueta">${x.etiqueta}</span></p>`)}
    </div>`}
  </section>`;
}
