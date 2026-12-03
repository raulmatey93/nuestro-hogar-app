import { html, useState } from '../vendor/standalone.module.js';
import { Boton, Campo } from '../ui/controls.js';
import { Cabecera } from '../ui/shell.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar, cambiar } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { hoyMadrid, fechaLarga } from '../lib/dates.js';
import { Vacunas } from './bebe-vacunas.js';
import { Tallas } from './bebe-tallas.js';
import { ListaSalida } from './bebe-lista.js';
import { Hitos } from './bebe-hitos.js';
import { Crecimiento } from './bebe-crecimiento.js';

const PESTANAS = [
  { clave: undefined, etiqueta: 'Vacunas', ruta: '/bebe', Sub: Vacunas },
  { clave: 'tallas', etiqueta: 'Tallas', ruta: '/bebe/tallas', Sub: Tallas },
  { clave: 'salida', etiqueta: 'Salida', ruta: '/bebe/salida', Sub: ListaSalida },
  { clave: 'hitos', etiqueta: 'Hitos', ruta: '/bebe/hitos', Sub: Hitos },
  { clave: 'crecimiento', etiqueta: 'Crecimiento', ruta: '/bebe/crecimiento', Sub: Crecimiento },
];

/** Sin fecha de nacimiento no hay edad ni vacunas: se pide aquí mismo. */
function PedirNacimiento({ bebe, hoyIso }) {
  const [valor, setValor] = useState('');
  const [error, setError] = useState('');
  const guardar = (ev) => {
    ev.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) { setError('Elige la fecha.'); return; }
    if (valor > hoyIso) { setError('La fecha no puede ser posterior a hoy.'); return; }
    cambiar('Personas', bebe.id, { nacimiento: valor });
  };
  return html`<section class="bloque" aria-labelledby="bebe-nacimiento">
    <div class="bloque__cabecera"><h2 id="bebe-nacimiento">Falta la fecha de nacimiento</h2></div>
    <p class="texto-2">Con ella se calculan la edad y las fechas previstas de las vacunas.</p>
    <form class="formulario" onSubmit=${guardar}>
      <${Campo} etiqueta="Fecha de nacimiento" name="bebe-nacimiento" type="date" max=${hoyIso} value=${valor}
        error=${error} onInput=${(e) => { setValor(e.currentTarget.value); setError(''); }} />
      <div class="formulario__acciones"><${Boton} tipo="primario" type="submit">Guardar<//></div>
    </form>
  </section>`;
}

/** Pantalla Bebé: pestañas y subpantalla según la ruta. */
export function Bebe({ partes = [], query }) {
  const personas = useTabla('Personas');
  const sync = useEstadoSync();
  const hoyIso = hoyMadrid();
  const bebe = globalThis.NH.bebe.bebe(personas);
  const actual = PESTANAS.find((p) => p.clave === partes[1]) || PESTANAS[0];

  const fase = faseCarga(personas.length > 0, sync);
  if (!bebe) {
    let cuerpo;
    if (fase === 'cargando') cuerpo = html`<${Cargando} filas=${3} etiqueta="Cargando" />`;
    else if (fase === 'error' || fase === 'sin_sesion') {
      cuerpo = html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    } else {
      cuerpo = html`<${Vacio} titulo="Falta el bebé" texto="Esta sección necesita una persona con el rol «bebé» y su fecha de nacimiento. Con ella se calculan la edad y las fechas de las vacunas." />`;
    }
    return html`<${Cabecera} titulo="Bebé" />${cuerpo}`;
  }

  const edad = bebe.nacimiento ? globalThis.NH.bebe.edad(bebe.nacimiento, hoyIso) : null;
  const subtitulo = edad ? `${edad.texto}, nació el ${fechaLarga(bebe.nacimiento)}` : null;
  const Sub = actual.Sub;

  return html`
    <${Cabecera} titulo=${bebe.nombre || 'Bebé'} subtitulo=${subtitulo} />
    <nav class="pestanas" aria-label="Bebé">
      ${PESTANAS.map((p) => html`<a class="pestana" href=${'#' + p.ruta} aria-current=${p === actual ? 'page' : null}>${p.etiqueta}</a>`)}
    </nav>
    ${bebe.nacimiento ? html`<${Sub} bebe=${bebe} hoyIso=${hoyIso} query=${query} />`
      : html`<${PedirNacimiento} bebe=${bebe} hoyIso=${hoyIso} />`}`;
}
