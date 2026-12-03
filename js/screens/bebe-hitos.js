import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { Vacio } from '../ui/states.js';
import { SubirArchivo } from '../ui/archivo.js';
import { useTabla, insertar, cambiar, eliminar } from '../store.js';
import { fechaLarga } from '../lib/dates.js';
import { navegar } from '../router.js';
import { fechaValida, mensajeSensible } from './bebe-comun.js';

/** Hitos con foto opcional (la foto se sube a la carpeta «Fotos» de Drive). */
export function Hitos({ hoyIso, query }) {
  const hitos = useTabla('Hitos');
  const [ed, setEd] = useState(null);
  const [error, setError] = useState('');
  const ordenados = useMemo(() => hitos.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''))), [hitos]);

  const abrir = (h) => {
    setError('');
    setEd(h ? { id: h.id, fecha: h.fecha || hoyIso, titulo: h.titulo || '', texto: h.texto || '', fotoUrl: h.fotoUrl || '' }
      : { id: null, fecha: hoyIso, titulo: '', texto: '', fotoUrl: '' });
  };
  useEffect(() => {
    if (query && query.get('nuevo') === '1') { abrir(null); navegar('/bebe/hitos', { reemplazar: true }); }
  }, []);

  const guardar = () => {
    const titulo = ed.titulo.trim();
    if (!titulo) { setError('El hito necesita un título.'); return; }
    const campos = { fecha: fechaValida(ed.fecha) || hoyIso, titulo, texto: ed.texto.trim(), fotoUrl: ed.fotoUrl || '' };
    const sensible = mensajeSensible(campos);
    if (sensible) { setError(sensible); return; }
    if (ed.id) cambiar('Hitos', ed.id, campos); else insertar('Hitos', campos);
    setEd(null);
  };
  const poner = (k) => (e) => { setError(''); const v = e.currentTarget.value; setEd((p) => ({ ...p, [k]: v })); };

  return html`
    <section class="bloque" aria-labelledby="bebe-hitos">
      <div class="bloque__cabecera"><h2 id="bebe-hitos">Hitos</h2>
        <${Boton} tipo="texto" icono="plus" onClick=${() => abrir(null)}>Añadir<//></div>
      ${ordenados.length === 0
        ? html`<${Vacio} titulo="Aún no hay hitos" texto="La primera sonrisa, el primer baño, la primera salida: apúntalos con una foto para encontrarlos luego."
            accion=${html`<${Boton} tipo="primario" icono="hito" onClick=${() => abrir(null)}>Añadir el primero<//>`} />`
        : html`<ul class="filas">${ordenados.map((h) => html`<li><button type="button" class="fila fila--boton" onClick=${() => abrir(h)}>
            <span class="fila__principal">
              <span class="fila__titulo">${h.titulo}</span>
              <span class="fila__meta">${h.fecha ? fechaLarga(h.fecha) : ''}${h.texto ? `. ${h.texto}` : ''}</span>
            </span>
            ${h.fotoUrl && html`<${Icono} nombre="foto" tam=${20} titulo="Tiene foto" />`}
          </button></li>`)}</ul>`}
    </section>

    <${Hoja} abierta=${!!ed} titulo=${ed && ed.id ? 'Hito' : 'Nuevo hito'} onCerrar=${() => setEd(null)}
      pie=${html`<${Boton} onClick=${() => setEd(null)}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
      ${ed && html`<div class="formulario">
        <${Campo} etiqueta="Qué ha pasado" name="hito-titulo" value=${ed.titulo} onInput=${poner('titulo')} autocomplete="off" />
        <${Campo} etiqueta="Fecha" name="hito-fecha" type="date" value=${ed.fecha} onInput=${poner('fecha')} />
        <${Campo} etiqueta="Notas" name="hito-texto" multilinea value=${ed.texto} onInput=${poner('texto')} />
        <${SubirArchivo} carpeta="Fotos" solo="foto" etiqueta="Foto" url=${ed.fotoUrl}
          onSubido=${({ url }) => setEd((p) => ({ ...p, fotoUrl: url }))} />
        ${error && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />${error}</p>`}
        ${ed.id && html`<${Boton} tipo="texto" icono="basura" class="bebe-peligro" onClick=${() => { eliminar('Hitos', ed.id); setEd(null); }}>Eliminar hito<//>`}
      </div>`}
    <//>`;
}
