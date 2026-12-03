import { html, useEffect, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Interruptor } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { SubirArchivo } from '../ui/archivo.js';
import { insertar, cambiar, eliminar } from '../store.js';
import { Seleccion, esEnlace, fechaValida, mensajeSensible } from './bebe-comun.js';

export const TIPOS = ['Documento', 'Factura', 'Manual', 'Garantía', 'Seguro', 'Identidad', 'Médico', 'Otro'];
const CARPETA_DE = { Factura: 'Facturas', Manual: 'Manuales' };

const VACIO = { id: null, titulo: '', tipo: 'Documento', etiquetas: '', fecha: '', vencimiento: '', url: '', sensible: false, relacion: '', notas: '' };

function desdeDoc(d) {
  if (!d || !d.id) return { ...VACIO };
  return { id: d.id, titulo: d.titulo || '', tipo: d.tipo || 'Documento', etiquetas: globalThis.NH.documentos.etiquetas(d).join(', '),
    fecha: d.fecha || '', vencimiento: d.vencimiento || '', url: d.url || '', sensible: !!d.sensible, relacion: d.relacion || '', notas: d.notas || '' };
}

/** Hoja de alta y edición de un documento. `doc`: fila a editar, `{}` para uno nuevo, null cerrada. */
export function DocumentoHoja({ doc, onCerrar }) {
  const [f, setF] = useState(VACIO);
  const [error, setError] = useState('');
  useEffect(() => { if (doc) { setError(''); setF(desdeDoc(doc)); } }, [doc]);
  const poner = (k) => (e) => { setError(''); const v = e.currentTarget.value; setF((p) => ({ ...p, [k]: v })); };
  const tipos = TIPOS.includes(f.tipo) ? TIPOS : [...TIPOS, f.tipo];
  const carpeta = f.sensible ? 'Privado' : CARPETA_DE[f.tipo] || 'Documentos';

  const guardar = () => {
    const titulo = f.titulo.trim();
    if (!titulo) { setError('El documento necesita un título.'); return; }
    const url = f.url.trim();
    if (url && !esEnlace(url)) { setError('El enlace debe empezar por https://.'); return; }
    const campos = {
      titulo, tipo: f.tipo, etiquetas: f.etiquetas.split(',').map((t) => t.trim()).filter(Boolean), fecha: fechaValida(f.fecha) || null,
      vencimiento: fechaValida(f.vencimiento) || null, url, sensible: f.sensible, relacion: f.relacion.trim(), notas: f.notas.trim(),
    };
    const sensible = mensajeSensible(campos);
    if (sensible) { setError(sensible); return; }
    if (doc.id) cambiar('Documentos', doc.id, campos); else insertar('Documentos', campos);
    onCerrar();
  };

  return html`<${Hoja} abierta=${!!doc} titulo=${doc && doc.id ? 'Documento' : 'Nuevo documento'} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    ${doc && html`<div class="formulario">
      <${Campo} etiqueta="Título" name="doc-titulo" value=${f.titulo} onInput=${poner('titulo')} autocomplete="off" />
      <${Seleccion} etiqueta="Tipo" name="doc-tipo" valor=${f.tipo} opciones=${tipos.map((t) => ({ valor: t, texto: t }))} onCambio=${(v) => setF((p) => ({ ...p, tipo: v }))} />
      <${Interruptor} etiqueta="Sensible: en la lista solo se ve el título" marcado=${f.sensible} onCambio=${(v) => setF((p) => ({ ...p, sensible: v }))} />
      <${SubirArchivo} carpeta=${carpeta} etiqueta=${`Archivo (se guarda en ${carpeta})`} url=${f.url}
        onSubido=${({ url }) => setF((p) => ({ ...p, url }))} />
      <${Campo} etiqueta="Etiquetas" name="doc-etiquetas" value=${f.etiquetas} onInput=${poner('etiquetas')} autocomplete="off" ayuda="Separadas por comas." />
      <div class="formulario__par">
        <${Campo} etiqueta="Fecha del documento" name="doc-fecha" type="date" value=${f.fecha} onInput=${poner('fecha')} />
        <${Campo} etiqueta="Vence el" name="doc-vence" type="date" value=${f.vencimiento} onInput=${poner('vencimiento')} />
      </div>
      <${Campo} etiqueta="Relacionado con" name="doc-relacion" value=${f.relacion} onInput=${poner('relacion')} autocomplete="off" ayuda="Una persona, un servicio, el coche…" />
      <${Campo} etiqueta="Notas" name="doc-notas" multilinea value=${f.notas} onInput=${poner('notas')} />
      <p class="texto-2">No escribas aquí números de tarjeta ni IBAN completos: la app no los guarda.</p>
      ${error && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />${error}</p>`}
      ${doc.id && html`<${Boton} tipo="texto" icono="basura" class="bebe-peligro" onClick=${() => { eliminar('Documentos', doc.id); onCerrar(); }}>Quitar de la lista<//>`}
    </div>`}
  <//>`;
}
