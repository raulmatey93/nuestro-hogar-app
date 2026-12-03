import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Cabecera } from '../ui/shell.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { hoyMadrid, fechaCorta } from '../lib/dates.js';
import { navegar } from '../router.js';
import { DocumentoHoja } from './documentos-form.js';
import { diasTexto } from './bebe-comun.js';

function Fila({ d, hoyIso, onEditar }) {
  const NH = globalThis.NH;
  const v = NH.documentos.vencimiento(d, hoyIso);
  // Un documento sensible solo enseña su título: sin tipo, etiquetas ni notas.
  const meta = d.sensible ? [] : [
    d.tipo || null,
    NH.documentos.etiquetas(d).join(', ') || null,
    v ? (v.dias < 0 ? `venció el ${fechaCorta(d.vencimiento, hoyIso)}` : `vence ${diasTexto(v.dias)}, ${fechaCorta(d.vencimiento, hoyIso)}`) : null,
  ].filter(Boolean);
  const cuerpo = html`<span class="fila__principal">
    <span class="fila__titulo">${d.sensible && html`<${Icono} nombre="candado" tam=${16} titulo="Sensible" /> `}${d.titulo}</span>
    ${meta.length > 0 && html`<span class="fila__meta">${meta.join('. ')}</span>`}
    ${d.sensible && d.url && html`<span class="fila__meta">Se abre en Drive</span>`}
  </span>`;
  const urgente = !d.sensible && v && v.dias >= 0 && v.dias <= 30;
  return html`<li class="paquete">
    ${d.url
      ? html`<a class="fila fila--boton" href=${d.url} target="_blank" rel="noopener">${cuerpo}<${Icono} nombre="externo" tam=${18} /></a>`
      : html`<div class="fila">${cuerpo}</div>`}
    ${urgente && html`<span class="marca-urgente">pronto</span>`}
    <${Boton} tipo="texto" icono="editar" etiqueta=${`Editar ${d.titulo}`} onClick=${() => onEditar(d)} />
  </li>`;
}

/** Documentos: búsqueda, etiquetas y vencimientos. `?nuevo=1` abre el alta. */
export function Documentos({ query }) {
  const docs = useTabla('Documentos');
  const sync = useEstadoSync();
  const hoyIso = hoyMadrid();
  const [q, setQ] = useState('');
  const [etiqueta, setEtiqueta] = useState('');
  const [ed, setEd] = useState(null);

  useEffect(() => {
    if (query && query.get('nuevo') === '1') { setEd({}); navegar('/documentos', { reemplazar: true }); }
  }, []);

  const NH = globalThis.NH;
  const etiquetas = useMemo(() => NH.documentos.todasEtiquetas(docs.filter((d) => !d.sensible)), [docs]);
  const lista = useMemo(() => NH.documentos.filtrar(docs, q, etiqueta).sort((a, b) =>
    String(a.vencimiento || '9999').localeCompare(String(b.vencimiento || '9999')) || String(a.titulo).localeCompare(String(b.titulo), 'es')), [docs, q, etiqueta]);
  const fase = faseCarga(docs.length > 0, sync);
  const alta = html`<${Boton} tipo="primario" icono="plus" onClick=${() => setEd({})}>Nuevo documento<//>`;

  let cuerpo;
  if (fase === 'cargando') cuerpo = html`<${Cargando} filas=${4} etiqueta="Cargando los documentos" />`;
  else if (fase === 'error' || fase === 'sin_sesion') {
    cuerpo = html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
  } else if (fase === 'vacio') {
    cuerpo = html`<${Vacio} titulo="Aún no hay documentos" texto="Apunta aquí pólizas, garantías, manuales o facturas con su enlace de Drive y su vencimiento, y la app avisará cuando toque renovarlos." accion=${alta} />`;
  } else {
    cuerpo = html`<section class="bloque" aria-labelledby="doc-lista">
      <h2 id="doc-lista" class="visually-hidden">Documentos</h2>
      <${Campo} etiqueta="Buscar un documento" name="doc-buscar" type="search" value=${q} autocomplete="off"
        onInput=${(e) => setQ(e.currentTarget.value)} ayuda=${`${docs.length} ${docs.length === 1 ? 'documento' : 'documentos'}`} />
      ${etiquetas.length > 0 && html`<div class="chips chips--desliza" role="group" aria-label="Filtrar por etiqueta">
        <${Chip} activo=${etiqueta === ''} onClick=${() => setEtiqueta('')}>Todos<//>
        ${etiquetas.map((t) => html`<${Chip} activo=${etiqueta === t} onClick=${() => setEtiqueta(etiqueta === t ? '' : t)}>${t}<//>`)}
      </div>`}
      ${lista.length === 0
        ? html`<${Vacio} titulo="Nada con eso" texto="Prueba con otra palabra o quita el filtro de etiqueta." />`
        : html`<ul class="filas">${lista.map((d) => html`<${Fila} d=${d} hoyIso=${hoyIso} onEditar=${setEd} />`)}</ul>`}
    </section>`;
  }

  return html`
    <${Cabecera} titulo="Documentos">${docs.length > 0 && alta}<//>
    ${cuerpo}
    <${DocumentoHoja} doc=${ed} onCerrar=${() => setEd(null)} />`;
}
