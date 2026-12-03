import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { useTabla, insertar, eliminar } from '../store.js';
import { fechaCorta } from '../lib/dates.js';
import { fechaValida, mensajeSensible } from './bebe-comun.js';

const TIPOS = [
  { clave: 'ropa', etiqueta: 'Ropa', ejemplo: '56' },
  { clave: 'pañal', etiqueta: 'Pañal', ejemplo: '2' },
  { clave: 'calzado', etiqueta: 'Calzado', ejemplo: '17' },
];

/** Tallas de ropa, pañal y calzado: la vigente de cada una y el historial. */
export function Tallas({ hoyIso }) {
  const NH = globalThis.NH;
  const tallas = useTabla('Tallas');
  const [ed, setEd] = useState(null);
  const [error, setError] = useState('');

  const historial = useMemo(() => tallas.slice().sort((a, b) => String(b.desde || '').localeCompare(String(a.desde || ''))), [tallas]);
  const abrir = (tipo) => { setError(''); setEd({ tipo: tipo || 'ropa', valor: '', desde: hoyIso }); };

  const guardar = () => {
    const valor = ed.valor.trim();
    if (!valor) { setError('Escribe la talla.'); return; }
    const campos = { tipo: ed.tipo, valor, desde: fechaValida(ed.desde) || hoyIso };
    const sensible = mensajeSensible(campos);
    if (sensible) { setError(sensible); return; }
    insertar('Tallas', campos);
    setEd(null);
  };

  return html`
    <section class="bloque" aria-labelledby="bebe-tallas">
      <div class="bloque__cabecera"><h2 id="bebe-tallas">Tallas vigentes</h2>
        <${Boton} tipo="texto" icono="plus" onClick=${() => abrir(null)}>Cambiar talla<//></div>
      <div class="cifras">
        ${TIPOS.map((t) => {
          const v = NH.bebe.tallaVigente(tallas, t.clave, hoyIso);
          return html`<p class="cifra"><span class="cifra__valor num">${v ? v.valor : 'sin dato'}</span>
            <span class="cifra__etiqueta">${t.etiqueta}${v && v.desde ? `, desde el ${fechaCorta(v.desde, hoyIso)}` : ''}</span></p>`;
        })}
      </div>
      ${tallas.length === 0 && html`<p class="texto-2">Apunta la talla de ropa, de pañal y de calzado cuando cambie: aquí verás siempre la vigente, y la compra de pañales sabrá cuál es.</p>`}
    </section>

    ${historial.length > 0 && html`<section class="bloque" aria-labelledby="bebe-tallas-hist">
      <div class="bloque__cabecera"><h2 id="bebe-tallas-hist">Historial</h2></div>
      <ul class="filas">${historial.map((t) => html`<li><div class="fila">
        <span class="fila__principal">
          <span class="fila__titulo">${(TIPOS.find((x) => x.clave === t.tipo) || { etiqueta: t.tipo }).etiqueta}: <span class="num">${t.valor}</span></span>
          <span class="fila__meta">${t.desde ? `Desde el ${fechaCorta(t.desde, hoyIso)}` : 'Sin fecha'}</span>
        </span>
        <${Boton} tipo="texto" icono="basura" etiqueta=${`Quitar la talla ${t.valor}`} onClick=${() => eliminar('Tallas', t.id)} />
      </div></li>`)}</ul>
    </section>`}

    <${Hoja} abierta=${!!ed} titulo="Nueva talla" onCerrar=${() => setEd(null)}
      pie=${html`<${Boton} onClick=${() => setEd(null)}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
      ${ed && html`<div class="formulario">
        <div class="campo"><span class="campo__etiqueta">Tipo</span>
          <div class="chips" role="group" aria-label="Tipo de talla">
            ${TIPOS.map((t) => html`<${Chip} activo=${ed.tipo === t.clave} onClick=${() => setEd((p) => ({ ...p, tipo: t.clave }))}>${t.etiqueta}<//>`)}
          </div></div>
        <${Campo} etiqueta="Talla" name="talla-valor" value=${ed.valor} autocomplete="off"
          placeholder=${(TIPOS.find((t) => t.clave === ed.tipo) || {}).ejemplo}
          onInput=${(e) => { setError(''); const v = e.currentTarget.value; setEd((p) => ({ ...p, valor: v })); }} />
        <${Campo} etiqueta="Desde" name="talla-desde" type="date" value=${ed.desde}
          onInput=${(e) => { const v = e.currentTarget.value; setEd((p) => ({ ...p, desde: v })); }} />
        ${error && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />${error}</p>`}
      </div>`}
    <//>`;
}
