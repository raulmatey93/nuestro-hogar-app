import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Vacio } from '../ui/states.js';
import { useTabla, insertar, cambiar, eliminar } from '../store.js';
import { mensajeSensible } from './bebe-comun.js';

const LISTA = 'salida-bebe';

/** Lista de cosas que llevar al salir de casa con el bebé: marcar, añadir y reiniciar. */
export function ListaSalida() {
  const NH = globalThis.NH;
  const listas = useTabla('Listas');
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const items = useMemo(() => NH.bebe.itemsLista(listas, LISTA), [listas]);
  const marcados = items.filter((i) => i.marcado).length;

  const anadir = (e) => {
    e.preventDefault();
    const item = texto.trim();
    if (!item) return;
    const campos = { lista: LISTA, item, orden: items.reduce((m, i) => Math.max(m, i.orden || 0), 0) + 1, marcado: false };
    const sensible = mensajeSensible(campos);
    if (sensible) { setError(sensible); return; }
    insertar('Listas', campos);
    setTexto('');
  };
  const reiniciar = () => NH.bebe.paraReiniciar(items).forEach((id) => cambiar('Listas', id, { marcado: false }));

  return html`<section class="bloque" aria-labelledby="bebe-salida">
    <div class="bloque__cabecera"><h2 id="bebe-salida">Lista para salir</h2>
      ${items.length > 0 && html`<span class="texto-2 num">${marcados} de ${items.length}</span>`}</div>
    ${items.length === 0
      ? html`<${Vacio} titulo="La lista está vacía" texto="Apunta lo que no puede faltar al salir con el bebé. Se marca por el camino y se reinicia para la próxima salida." />`
      : html`<ul class="filas">${items.map((i) => html`<li class="bebe-item">
          <button type="button" class="fila fila--boton" role="checkbox" aria-checked=${i.marcado ? 'true' : 'false'}
            onClick=${() => cambiar('Listas', i.id, { marcado: !i.marcado })}>
            <${Icono} nombre=${i.marcado ? 'circulo-check' : 'circulo'} tam=${24} />
            <span class=${'fila__principal' + (i.marcado ? ' bebe-hecho' : '')}><span class="fila__titulo">${i.item}</span></span>
          </button>
          <${Boton} tipo="texto" icono="basura" etiqueta=${`Quitar ${i.item}`} onClick=${() => eliminar('Listas', i.id)} />
        </li>`)}</ul>`}
    <form class="bebe-anadir" onSubmit=${anadir}>
      <${Campo} etiqueta="Añadir a la lista" name="salida-nuevo" value=${texto} autocomplete="off" error=${error}
        onInput=${(e) => { setError(''); setTexto(e.currentTarget.value); }} />
      <${Boton} type="submit" tipo="primario" icono="plus" disabled=${!texto.trim()}>Añadir<//>
    </form>
    ${marcados > 0 && html`<div class="bloque__pie"><${Boton} icono="deshacer" onClick=${reiniciar}>Reiniciar la lista<//></div>`}
  </section>`;
}
