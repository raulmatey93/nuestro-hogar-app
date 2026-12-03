import { html, useState, useEffect } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { cambiar } from '../store.js';
import { leerNumero } from './piscina-datos.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const RANGOS = [
  { clave: 'cloroLibre', etiqueta: 'Cloro libre', unidad: 'mg/L' },
  { clave: 'ph', etiqueta: 'pH', unidad: '' },
  { clave: 'alcalinidad', etiqueta: 'Alcalinidad', unidad: 'mg/L' },
];
const CLORACION = [['liquido', 'Cloro líquido'], ['pastillas', 'Pastillas'], ['salina', 'Electrólisis salina']];

const txt = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));

function desdeAjustes(a) {
  const rangos = {};
  for (const r of RANGOS) {
    const x = a.rangos[r.clave];
    rangos[r.clave] = { min: txt(x.min), max: txt(x.max), fuente: x.fuente || '' };
  }
  return {
    volumen: txt(a.volumen), referencia: txt(a.referenciaPresion), atento: txt(a.umbrales.presionAtento), revisar: txt(a.umbrales.presionRevisar),
    desde: String(a.temporada.desdeMes), hasta: String(a.temporada.hastaMes), cloracion: a.cloracion, rangos,
  };
}

/** Hoja de ajustes de la piscina: volumen, referencia, rangos con su fuente, temporada y tipo de cloración. */
export function AjustesPiscina({ abierta, onCerrar, ajustes }) {
  const [f, setF] = useState(() => desdeAjustes(ajustes));
  const [errores, setErrores] = useState({});
  useEffect(() => { if (abierta) { setF(desdeAjustes(ajustes)); setErrores({}); } }, [abierta]);

  const poner = (k) => (e) => setF((p) => ({ ...p, [k]: e.currentTarget.value }));
  const ponerRango = (clave, k) => (e) => {
    const v = e.currentTarget.value;
    setF((p) => ({ ...p, rangos: { ...p.rangos, [clave]: { ...p.rangos[clave], [k]: v } } }));
  };

  const guardar = (e) => {
    e.preventDefault();
    const err = {};
    const vol = leerNumero(f.volumen);
    const ref = leerNumero(f.referencia);
    const atento = leerNumero(f.atento);
    const revisar = leerNumero(f.revisar);
    if (vol === null || vol <= 0) err.volumen = 'Escribe el volumen en m³.';
    if (ref === null || ref <= 0) err.referencia = 'Escribe la presión de referencia en bar.';
    if (atento === null || atento <= 0) err.atento = 'Escribe un aumento mayor que cero.';
    if (revisar === null || revisar <= 0) err.revisar = 'Escribe un aumento mayor que cero.';
    if (atento !== null && revisar !== null && revisar < atento) err.revisar = 'Debe ser igual o mayor que «atento».';
    const rangos = {};
    for (const r of RANGOS) {
      const x = f.rangos[r.clave];
      const min = x.min.trim() === '' ? null : leerNumero(x.min);
      const max = x.max.trim() === '' ? null : leerNumero(x.max);
      if ((x.min.trim() !== '' && min === null) || (x.max.trim() !== '' && max === null)) err[r.clave] = 'Escribe números.';
      else if (min !== null && max !== null && min > max) err[r.clave] = 'El mínimo no puede superar al máximo.';
      rangos[r.clave] = { min, max, unidad: r.unidad, fuente: x.fuente.trim() };
    }
    setErrores(err);
    if (Object.keys(err).length) return;
    cambiar('Ajustes', 'piscina', {
      valor: {
        volumen: vol, referenciaPresion: ref, rangos, cloracion: f.cloracion,
        temporada: { desdeMes: Number(f.desde), hastaMes: Number(f.hasta) },
        umbrales: { presionAtento: atento, presionRevisar: revisar },
      },
    });
    onCerrar();
  };

  return html`<${Hoja} abierta=${abierta} titulo="Ajustes de la piscina" onCerrar=${onCerrar}>
    <form class="formulario" onSubmit=${guardar} novalidate>
      <div class="formulario__par">
        <${Campo} etiqueta="Volumen (m³)" name="volumen" inputmode="decimal" autocomplete="off" value=${f.volumen}
          onInput=${poner('volumen')} error=${errores.volumen} />
        <${Campo} etiqueta="Presión de referencia (bar)" name="referencia" inputmode="decimal" autocomplete="off" value=${f.referencia}
          onInput=${poner('referencia')} error=${errores.referencia} />
      </div>
      <p class="tenue pequeno">Si registras un lavado con nueva referencia, esa referencia manda sobre la de aquí.</p>
      <div class="formulario__par">
        <${Campo} etiqueta="Atento a partir de (+ bar)" name="atento" inputmode="decimal" autocomplete="off" value=${f.atento}
          onInput=${poner('atento')} error=${errores.atento} />
        <${Campo} etiqueta="Revisar filtro a partir de (+ bar)" name="revisar" inputmode="decimal" autocomplete="off" value=${f.revisar}
          onInput=${poner('revisar')} error=${errores.revisar} />
      </div>
      <p class="tenue pequeno">Los umbrales de presión son orientativos. El aviso de Hoy salta con el de revisar el filtro.</p>

      <fieldset class="piscina-grupo">
        <legend>Rangos objetivo</legend>
        ${RANGOS.map((r) => html`<div class="piscina-rango">
          <p class="piscina-rango__nombre">${r.etiqueta}${r.unidad && ` (${r.unidad})`}</p>
          <div class="formulario__par">
            <${Campo} etiqueta="Mínimo" name=${`${r.clave}-min`} inputmode="decimal" autocomplete="off" value=${f.rangos[r.clave].min}
              onInput=${ponerRango(r.clave, 'min')} error=${errores[r.clave]} />
            <${Campo} etiqueta="Máximo" name=${`${r.clave}-max`} inputmode="decimal" autocomplete="off" value=${f.rangos[r.clave].max}
              onInput=${ponerRango(r.clave, 'max')} />
          </div>
          <${Campo} etiqueta="Fuente" name=${`${r.clave}-fuente`} autocomplete="off" value=${f.rangos[r.clave].fuente}
            onInput=${ponerRango(r.clave, 'fuente')}
            ayuda=${f.rangos[r.clave].min === '' && f.rangos[r.clave].max === '' ? 'Sin rango: rellénalo con un valor de una fuente fiable e indica cuál.' : null} />
        </div>`)}
      </fieldset>

      <fieldset class="piscina-grupo">
        <legend>Temporada de baño</legend>
        <div class="formulario__par">
          <label class="campo"><span class="campo__etiqueta">Desde</span>
            <select class="campo__control" value=${f.desde} onChange=${poner('desde')}>
              ${MESES.map((m, i) => html`<option value=${String(i + 1)} selected=${f.desde === String(i + 1)}>${m}</option>`)}
            </select></label>
          <label class="campo"><span class="campo__etiqueta">Hasta</span>
            <select class="campo__control" value=${f.hasta} onChange=${poner('hasta')}>
              ${MESES.map((m, i) => html`<option value=${String(i + 1)} selected=${f.hasta === String(i + 1)}>${m}</option>`)}
            </select></label>
        </div>
        <p class="tenue pequeno">En temporada se pide una lectura cada 2 o 3 días; fuera de ella, una por semana.</p>
      </fieldset>

      <fieldset class="piscina-grupo">
        <legend>Cloración</legend>
        <div class="chips">
          ${CLORACION.map(([k, e]) => html`<${Chip} activo=${f.cloracion === k} onClick=${() => setF((p) => ({ ...p, cloracion: k }))}>${e}<//>`)}
        </div>
        <p class="tenue pequeno">La dosis de cloro solo se calcula con cloro líquido y una concentración registrada.</p>
      </fieldset>
      <${Boton} tipo="primario" type="submit" ancho>Guardar ajustes<//>
    </form>
  <//>`;
}
