import { html, useState, useEffect, useMemo } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { Vacio } from '../ui/states.js';
import { insertar, eliminar } from '../store.js';
import { relativo } from '../lib/dates.js';
import { leerNumero, dec } from './piscina-datos.js';

const ASPECTOS = ['clara', 'turbia', 'verdosa', 'con espuma'];
// Límites de sentido común para cazar un error al teclear; no son rangos objetivo.
const CAMPOS = [
  { k: 'cloroLibre', etiqueta: 'Cloro libre (mg/L)', min: 0, max: 20, msg: 'entre 0 y 20 mg/L' },
  { k: 'ph', etiqueta: 'pH', min: 4, max: 10, msg: 'entre 4 y 10' },
  { k: 'alcalinidad', etiqueta: 'Alcalinidad (mg/L)', min: 0, max: 500, msg: 'entre 0 y 500 mg/L' },
  { k: 'tempAgua', etiqueta: 'Temperatura del agua (°C)', min: 0, max: 40, msg: 'entre 0 y 40 °C' },
  { k: 'presion', etiqueta: 'Presión del filtro (bar)', min: 0, max: 4, msg: 'entre 0 y 4 bar' },
];
const VACIO = { cloroLibre: '', ph: '', alcalinidad: '', tempAgua: '', presion: '' };

/** Alta de una lectura: basta con rellenar lo que se haya medido. */
export function LecturaHoja({ abierta, onCerrar, ultima }) {
  const [v, setV] = useState(VACIO);
  const [aspecto, setAspecto] = useState(null);
  const [notas, setNotas] = useState('');
  const [errores, setErrores] = useState({});
  useEffect(() => { if (abierta) { setV(VACIO); setAspecto(null); setNotas(''); setErrores({}); } }, [abierta]);

  const guardar = (e) => {
    e.preventDefault();
    const err = {};
    const campos = {};
    for (const c of CAMPOS) {
      const crudo = v[c.k].trim();
      if (crudo === '') continue;
      const n = leerNumero(crudo);
      if (n === null || n < c.min || n > c.max) err[c.k] = `Escribe un número ${c.msg}.`;
      else campos[c.k] = n;
    }
    if (!Object.keys(err).length && !Object.keys(campos).length && !aspecto && !notas.trim()) err.general = 'Escribe al menos un valor.';
    setErrores(err);
    if (Object.keys(err).length) return;
    if (aspecto) campos.aspecto = aspecto;
    if (notas.trim()) campos.notas = notas.trim();
    insertar('PiscinaLecturas', { fecha: new Date().toISOString(), ...campos });
    onCerrar();
  };

  return html`<${Hoja} abierta=${abierta} titulo="Lectura de la piscina" onCerrar=${onCerrar}>
    <form class="formulario" onSubmit=${guardar} novalidate>
      <p class="texto-2">Apunta lo que hayas medido hoy; lo que dejes vacío no se guarda.</p>
      ${errores.general && html`<p class="campo__ayuda campo__ayuda--error" role="alert">${errores.general}</p>`}
      <div class="formulario__par">
        ${CAMPOS.map((c) => html`<${Campo} etiqueta=${c.etiqueta} name=${c.k} inputmode="decimal" autocomplete="off" value=${v[c.k]}
          onInput=${(e) => setV((p) => ({ ...p, [c.k]: e.currentTarget.value }))} error=${errores[c.k]}
          placeholder=${ultima && ultima[c.k] !== null && ultima[c.k] !== undefined ? dec(ultima[c.k]) : ''} />`)}
      </div>
      <div>
        <p class="campo__etiqueta">Aspecto del agua</p>
        <div class="chips">
          ${ASPECTOS.map((a) => html`<${Chip} activo=${aspecto === a} onClick=${() => setAspecto(aspecto === a ? null : a)}>${a}<//>`)}
        </div>
      </div>
      <${Campo} etiqueta="Notas" name="notas" multilinea value=${notas} onInput=${(e) => setNotas(e.currentTarget.value)} />
      <${Boton} tipo="primario" type="submit" ancho>Guardar lectura<//>
    </form>
  <//>`;
}

function resumen(l) {
  return [
    l.cloroLibre != null && `cloro ${dec(l.cloroLibre)}`,
    l.ph != null && `pH ${dec(l.ph)}`,
    l.alcalinidad != null && `alcalinidad ${dec(l.alcalinidad)}`,
    l.tempAgua != null && `agua ${dec(l.tempAgua, 1)} °C`,
    l.presion != null && `${dec(l.presion)} bar`,
  ].filter(Boolean).join(', ');
}

export function ListaLecturas({ lecturas, ahora, onNueva }) {
  const [borrando, setBorrando] = useState(null);
  const lista = useMemo(() => [...lecturas].filter((l) => l.fecha).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), [lecturas]);
  if (lista.length === 0) {
    return html`<${Vacio} titulo="Aún no hay lecturas"
      texto="Apunta el cloro, el pH y la presión del filtro cuando midas el agua. Con tres lecturas aparecen las tendencias."
      accion=${html`<${Boton} tipo="primario" icono="plus" onClick=${onNueva}>Apuntar una lectura<//>`} />`;
  }
  return html`<ul class="filas">
    ${lista.slice(0, 40).map((l) => html`<li>
      <div class="fila">
        <span class="fila__principal">
          <span class="fila__titulo num">${resumen(l) || 'Sin valores'}</span>
          <span class="fila__meta">${relativo(l.fecha, ahora)}${l.aspecto ? `, agua ${l.aspecto}` : ''}${l.notas ? `. ${l.notas}` : ''}</span>
        </span>
        ${borrando === l.id ? html`
          <${Boton} tipo="texto" onClick=${() => setBorrando(null)}>Cancelar<//>
          <${Boton} onClick=${() => { eliminar('PiscinaLecturas', l.id); setBorrando(null); }}>Borrar<//>` : html`
          <${Boton} tipo="texto" icono="basura" etiqueta=${`Borrar la lectura de ${relativo(l.fecha, ahora)}`} onClick=${() => setBorrando(l.id)} />`}
      </div>
    </li>`)}
  </ul>`;
}
