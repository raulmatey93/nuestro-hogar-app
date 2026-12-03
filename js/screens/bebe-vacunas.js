import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { Vacio } from '../ui/states.js';
import { useTabla, insertar, cambiar, eliminar } from '../store.js';
import { fechaCorta, fechaLarga } from '../lib/dates.js';
import { diasTexto, fechaValida, mensajeSensible } from './bebe-comun.js';

const vacio = { id: null, nombre: '', dosis: '', edad: '', fechaPrevista: '', fechaPuesta: '', notas: '' };

/** «Fuente: …» con la dirección web como enlace: una URL larga sin espacios sacaba la hoja de la pantalla. */
function Fuente({ texto }) {
  if (!texto) return html`<p class="texto-2">Fuente: añadida a mano</p>`;
  const m = /https?:\/\/\S+/.exec(texto);
  if (!m) return html`<p class="texto-2 bebe-fuente">Fuente: ${texto}</p>`;
  const antes = texto.slice(0, m.index).trim();
  return html`<p class="texto-2 bebe-fuente">Fuente: ${antes} <a href=${m[0]} target="_blank" rel="noopener noreferrer">Abrir el documento</a></p>`;
}

/** Vacunas: calendario oficial de la Comunitat Valenciana, próximas y puestas. */
export function Vacunas({ bebe, hoyIso }) {
  const NH = globalThis.NH;
  const vacunas = useTabla('Vacunas');
  const [ed, setEd] = useState(null);
  const [error, setError] = useState('');
  const [verPuestas, setVerPuestas] = useState(false);

  const pendientes = useMemo(() => NH.bebe.pendientes(vacunas), [vacunas]);
  const puestas = useMemo(() => vacunas.filter((v) => v.fechaPuesta).sort((a, b) => String(b.fechaPuesta).localeCompare(String(a.fechaPuesta))), [vacunas]);
  const faltan = useMemo(() => NH.bebe.faltantes(vacunas, bebe.nacimiento), [vacunas, bebe.nacimiento]);

  const cargarCalendario = () => faltan.forEach((v) => insertar('Vacunas', v));
  const abrir = (v) => {
    setError('');
    setEd(v ? { id: v.id, nombre: v.nombre || '', dosis: v.dosis || '', edad: v.edad || '', fechaPrevista: v.fechaPrevista || '',
      fechaPuesta: v.fechaPuesta || '', notas: v.notas || '' } : { ...vacio });
  };
  const poner = (k) => (e) => { setError(''); const valor = e.currentTarget.value; setEd((p) => ({ ...p, [k]: valor })); };

  const guardar = () => {
    const nombre = ed.nombre.trim();
    if (!nombre) { setError('La vacuna necesita un nombre.'); return; }
    const campos = { nombre, dosis: ed.dosis.trim(), edad: ed.edad.trim(), fechaPrevista: fechaValida(ed.fechaPrevista) || null,
      fechaPuesta: fechaValida(ed.fechaPuesta) || null, notas: ed.notas.trim() };
    const sensible = mensajeSensible(campos);
    if (sensible) { setError(sensible); return; }
    if (ed.id) cambiar('Vacunas', ed.id, campos); else insertar('Vacunas', campos);
    setEd(null);
  };
  const puesta = () => { setError(''); setEd((p) => ({ ...p, fechaPuesta: hoyIso })); };

  const Fila = ({ v }) => {
    const dias = v.fechaPrevista ? NH.util.daysBetween(hoyIso, v.fechaPrevista) : null;
    const meta = v.fechaPuesta ? `Puesta el ${fechaCorta(v.fechaPuesta, hoyIso)}`
      : v.fechaPrevista ? `Prevista el ${fechaCorta(v.fechaPrevista, hoyIso)}, ${diasTexto(dias)}` : 'Sin fecha prevista';
    return html`<li><button type="button" class="fila fila--boton" onClick=${() => abrir(v)}>
      <span class="fila__principal">
        <span class="fila__titulo">${v.nombre}${v.dosis ? `, ${v.dosis}` : ''}</span>
        <span class="fila__meta">${meta}${v.edad && !v.fechaPuesta ? `. Edad: ${v.edad.charAt(0).toLowerCase()}${v.edad.slice(1)}` : ''}</span>
      </span>
      ${v.fechaPuesta ? html`<${Icono} nombre="circulo-check" tam=${22} />` : html`<${Icono} nombre="flecha" tam=${18} />`}
    </button></li>`;
  };

  return html`
    <section class="bloque" aria-labelledby="bebe-vacunas">
      <div class="bloque__cabecera">
        <h2 id="bebe-vacunas">Próximas vacunas</h2>
        <${Boton} tipo="texto" icono="plus" onClick=${() => abrir(null)}>Añadir<//>
      </div>
      ${vacunas.length === 0
        ? html`<${Vacio} titulo="Aún no hay vacunas"
            texto=${`Se pueden cargar las del calendario oficial de la Comunitat Valenciana 2026, con la fecha prevista calculada desde el nacimiento (${fechaLarga(bebe.nacimiento)}). También puedes añadirlas a mano.`}
            accion=${html`<${Boton} tipo="primario" icono="jeringa" onClick=${cargarCalendario}>Cargar el calendario oficial<//>`} />`
        : pendientes.length === 0
          ? html`<p class="texto-2">No queda ninguna vacuna pendiente.</p>`
          : html`<ul class="filas">${pendientes.map((v) => html`<${Fila} v=${v} />`)}</ul>`}
      ${vacunas.length > 0 && faltan.length > 0 && html`<p class="nota"><${Icono} nombre="info" tam=${16} />
        Faltan ${faltan.length} ${faltan.length === 1 ? 'vacuna' : 'vacunas'} del calendario oficial en la lista.
        <${Boton} tipo="texto" onClick=${cargarCalendario}>Añadirlas<//></p>`}
    </section>

    ${puestas.length > 0 && html`<section class="bloque" aria-labelledby="bebe-puestas">
      <div class="bloque__cabecera"><h2 id="bebe-puestas">Puestas</h2>
        <${Boton} tipo="texto" onClick=${() => setVerPuestas((v) => !v)}>${verPuestas ? 'Ocultar' : `Ver las ${puestas.length}`}<//></div>
      ${verPuestas && html`<ul class="filas">${puestas.map((v) => html`<${Fila} v=${v} />`)}</ul>`}
    </section>`}

    <p class="texto-2 bebe-fuente">
      Calendario oficial de vacunaciones de la Comunitat Valenciana 2026, comprobado el ${fechaLarga(NH.bebe.FUENTE_COMPROBADA)}.
      ${' '}<a href=${NH.bebe.FUENTE_URL} target="_blank" rel="noopener">Ver la resolución en el DOGV</a>.
      Rotavirus, gripe y el anticuerpo frente al VRS dependen de la pauta o la campaña: no se calculan aquí.
      Las citas del pediatra están en <a href="#/agenda">Agenda</a>.
    </p>

    <${Hoja} abierta=${!!ed} titulo=${ed && ed.id ? 'Vacuna' : 'Añadir vacuna'} onCerrar=${() => setEd(null)}
      pie=${html`<${Boton} onClick=${() => setEd(null)}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
      ${ed && html`<div class="formulario">
        <${Campo} etiqueta="Vacuna" name="vac-nombre" value=${ed.nombre} onInput=${poner('nombre')} autocomplete="off" />
        <div class="formulario__par">
          <${Campo} etiqueta="Dosis" name="vac-dosis" value=${ed.dosis} onInput=${poner('dosis')} placeholder="1.ª dosis" autocomplete="off" />
          <${Campo} etiqueta="Edad" name="vac-edad" value=${ed.edad} onInput=${poner('edad')} placeholder="2 meses" autocomplete="off" />
        </div>
        <${Campo} etiqueta="Fecha prevista" name="vac-prevista" type="date" value=${ed.fechaPrevista} onInput=${poner('fechaPrevista')} />
        <${Campo} etiqueta="Fecha en que se puso" name="vac-puesta" type="date" value=${ed.fechaPuesta} onInput=${poner('fechaPuesta')}
          ayuda="Déjala vacía si aún no se ha puesto." />
        ${!ed.fechaPuesta && html`<${Boton} icono="check" onClick=${puesta}>Se puso hoy<//>`}
        <${Campo} etiqueta="Notas" name="vac-notas" multilinea value=${ed.notas} onInput=${poner('notas')} />
        ${ed.id && html`<${Fuente} texto=${(vacunas.find((v) => v.id === ed.id) || {}).fuente} />`}
        ${error && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />${error}</p>`}
        ${ed.id && html`<${Boton} tipo="texto" icono="basura" class="bebe-peligro" onClick=${() => { eliminar('Vacunas', ed.id); setEd(null); }}>Eliminar vacuna<//>`}
      </div>`}
    <//>`;
}
