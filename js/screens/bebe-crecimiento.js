import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { Vacio } from '../ui/states.js';
import { useTabla, insertar, eliminar } from '../store.js';
import { fechaCorta } from '../lib/dates.js';
import { numero } from '../lib/format.js';
import { parsearPrecio } from '../lib/compra.js';
import { fechaValida } from './bebe-comun.js';

const medida = (s) => (String(s).trim() === '' ? null : parsearPrecio(s));

/** Crecimiento opcional: peso, talla y perímetro craneal. Solo registro, sin percentiles ni interpretaciones. */
export function Crecimiento({ hoyIso }) {
  const filas = useTabla('Crecimiento');
  const [ed, setEd] = useState(null);
  const [error, setError] = useState('');
  const ordenadas = useMemo(() => filas.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''))), [filas]);

  const abrir = () => { setError(''); setEd({ fecha: hoyIso, peso: '', talla: '', perimetro: '' }); };
  const poner = (k) => (e) => { setError(''); const v = e.currentTarget.value; setEd((p) => ({ ...p, [k]: v })); };
  const guardar = () => {
    const peso = medida(ed.peso), talla = medida(ed.talla), perimetro = medida(ed.perimetro);
    if ([ed.peso, ed.talla, ed.perimetro].some((s, i) => String(s).trim() !== '' && ![peso, talla, perimetro][i] )) {
      setError('Escribe las medidas como números mayores que 0 (por ejemplo 4,25), o déjalas vacías.');
      return;
    }
    if (peso === null && talla === null && perimetro === null) { setError('Apunta al menos una medida.'); return; }
    insertar('Crecimiento', { fecha: fechaValida(ed.fecha) || hoyIso, peso, talla, perimetro });
    setEd(null);
  };
  const dato = (v, unidad) => (typeof v === 'number' ? `${numero(v)} ${unidad}` : null);

  return html`
    <section class="bloque" aria-labelledby="bebe-crec">
      <div class="bloque__cabecera"><h2 id="bebe-crec">Crecimiento</h2>
        <${Boton} tipo="texto" icono="plus" onClick=${abrir}>Añadir medida<//></div>
      ${ordenadas.length === 0
        ? html`<${Vacio} titulo="Sin medidas" texto="Es opcional. Si quieres, apunta el peso, la talla y el perímetro craneal de cada revisión. La app solo las guarda: no las compara ni las interpreta."
            accion=${html`<${Boton} icono="regla" onClick=${abrir}>Apuntar una medida<//>`} />`
        : html`<ul class="filas">${ordenadas.map((c) => html`<li><div class="fila">
            <span class="fila__principal">
              <span class="fila__titulo">${c.fecha ? fechaCorta(c.fecha, hoyIso) : 'Sin fecha'}</span>
              <span class="fila__meta num">${[dato(c.peso, 'kg'), dato(c.talla, 'cm'), dato(c.perimetro, 'cm de perímetro')].filter(Boolean).join(', ')}</span>
            </span>
            <${Boton} tipo="texto" icono="basura" etiqueta="Quitar esta medida" onClick=${() => eliminar('Crecimiento', c.id)} />
          </div></li>`)}</ul>
          <p class="texto-2">Solo registro: sin percentiles ni valoraciones.</p>`}
    </section>

    <${Hoja} abierta=${!!ed} titulo="Nueva medida" onCerrar=${() => setEd(null)}
      pie=${html`<${Boton} onClick=${() => setEd(null)}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
      ${ed && html`<div class="formulario">
        <${Campo} etiqueta="Fecha" name="crec-fecha" type="date" value=${ed.fecha} onInput=${poner('fecha')} />
        <div class="formulario__par">
          <${Campo} etiqueta="Peso (kg)" name="crec-peso" inputmode="decimal" value=${ed.peso} onInput=${poner('peso')} autocomplete="off" />
          <${Campo} etiqueta="Talla (cm)" name="crec-talla" inputmode="decimal" value=${ed.talla} onInput=${poner('talla')} autocomplete="off" />
        </div>
        <${Campo} etiqueta="Perímetro craneal (cm)" name="crec-perimetro" inputmode="decimal" value=${ed.perimetro} onInput=${poner('perimetro')} autocomplete="off" />
        ${error && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />${error}</p>`}
      </div>`}
    <//>`;
}
