import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar, insertar, cambiar, eliminar } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { fechaCorta, hoyMadrid } from '../lib/dates.js';
import { EditorTarea } from './tareas-editor.js';
import { useAdultos } from './tareas-comun.js';
import { EnlaceExterno, errorUrl, porNombre } from './casa-comun.js';

const ESTADOS = [
  { clave: 'en-uso', etiqueta: 'En uso' },
  { clave: 'con-problemas', etiqueta: 'Con problemas' },
  { clave: 'retirado', etiqueta: 'Retirado' },
];
const CATEGORIAS = ['Climatización', 'Cocina', 'Fontanería', 'Electrodomésticos', 'Seguridad', 'Exterior', 'Electricidad', 'Otro'];

const vacio = () => ({
  id: null, nombre: '', categoria: '', ubicacion: '', marcaModelo: '', compra: '', garantiaHasta: '',
  estado: 'en-uso', manualUrl: '', facturaUrl: '', notas: '',
});
const desde = (e) => ({
  id: e.id, nombre: e.nombre || '', categoria: e.categoria || '', ubicacion: e.ubicacion || '', marcaModelo: e.marcaModelo || '',
  compra: e.compra || '', garantiaHasta: e.garantiaHasta || '', estado: e.estado || 'en-uso',
  manualUrl: e.manualUrl || '', facturaUrl: e.facturaUrl || '', notas: e.notas || '',
});

/** Hoja de alta y edición de un elemento. */
function EditorElemento({ inicial, onCerrar, onBorrar }) {
  const [f, setF] = useState(inicial);
  const [error, setError] = useState(null);
  const poner = (k) => (v) => { setError(null); setF((p) => ({ ...p, [k]: v })); };
  const texto = (k) => (e) => poner(k)(e.currentTarget.value);
  const errorDe = (c) => (error && error.campo === c ? error.msg : '');
  const guardar = () => {
    const nombre = f.nombre.trim();
    if (!nombre) { setError({ campo: 'nombre', msg: 'El elemento necesita un nombre.' }); return; }
    for (const [campo, clave] of [['manual', 'manualUrl'], ['factura', 'facturaUrl']]) {
      const msg = errorUrl(f[clave]);
      if (msg) { setError({ campo, msg }); return; }
    }
    const campos = {
      nombre, categoria: f.categoria.trim(), ubicacion: f.ubicacion.trim(), marcaModelo: f.marcaModelo.trim(),
      compra: f.compra || null, garantiaHasta: f.garantiaHasta || null, estado: f.estado,
      manualUrl: f.manualUrl.trim(), facturaUrl: f.facturaUrl.trim(), notas: f.notas.trim(),
    };
    if (f.id) cambiar('Elementos', f.id, campos); else insertar('Elementos', campos);
    onCerrar();
  };
  return html`<${Hoja} abierta=${true} titulo=${f.id ? 'Editar elemento' : 'Nuevo elemento'} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    <div class="casa-hoja">
      <${Campo} etiqueta="Nombre" name="el-nombre" value=${f.nombre} onInput=${texto('nombre')} autocomplete="off" error=${errorDe('nombre')} />
      <div class="casa-hoja__par">
        <${Campo} etiqueta="Categoría" name="el-categoria" list="el-categorias" value=${f.categoria} onInput=${texto('categoria')} autocomplete="off" />
        <${Campo} etiqueta="Ubicación" name="el-ubicacion" value=${f.ubicacion} onInput=${texto('ubicacion')} autocomplete="off" />
      </div>
      <datalist id="el-categorias">${CATEGORIAS.map((c) => html`<option value=${c}></option>`)}</datalist>
      <${Campo} etiqueta="Marca y modelo" name="el-modelo" value=${f.marcaModelo} onInput=${texto('marcaModelo')} autocomplete="off" />
      <div class="casa-hoja__par">
        <${Campo} etiqueta="Fecha de compra" name="el-compra" type="date" value=${f.compra} onInput=${texto('compra')} />
        <${Campo} etiqueta="Garantía hasta" name="el-garantia" type="date" value=${f.garantiaHasta} onInput=${texto('garantiaHasta')} />
      </div>
      <div class="campo"><span class="campo__etiqueta">Estado</span>
        <div class="chips" role="group" aria-label="Estado">
          ${ESTADOS.map((s) => html`<${Chip} activo=${f.estado === s.clave} onClick=${() => poner('estado')(s.clave)}>${s.etiqueta}<//>`)}
        </div></div>
      <${Campo} etiqueta="Enlace al manual" name="el-manual" type="url" inputmode="url" value=${f.manualUrl} onInput=${texto('manualUrl')}
        placeholder="https://" autocomplete="off" error=${errorDe('manual')} />
      <${Campo} etiqueta="Enlace a la factura" name="el-factura" type="url" inputmode="url" value=${f.facturaUrl} onInput=${texto('facturaUrl')}
        placeholder="https://" autocomplete="off" error=${errorDe('factura')} ayuda="Un enlace a Drive u otro sitio; la app no guarda el archivo." />
      <${Campo} etiqueta="Notas" name="el-notas" multilinea=${true} value=${f.notas} onInput=${texto('notas')} />
      ${f.id && html`<${Boton} tipo="texto" icono="basura" class="casa-peligro" onClick=${onBorrar}>Eliminar elemento<//>`}
    </div>
  <//>`;
}

/** Ficha de un elemento: garantía, enlaces, revisiones e incidencias. */
function Ficha({ elemento, hoy, onCerrar, onEditar }) {
  const NH = globalThis.NH;
  const tareas = useTabla('Tareas');
  const incidencias = useTabla('Incidencias');
  const adultos = useAdultos();
  const [tarea, setTarea] = useState(null);
  const [plantillas, setPlantillas] = useState(false);
  const g = NH.casa.garantia(elemento, hoy);
  const revisiones = useMemo(() => NH.casa.revisionesDe(elemento.id, tareas), [tareas, elemento.id]);
  const propuestas = useMemo(() => {
    const ya = new Set(revisiones.map((r) => NH.util.normalizeText(r.titulo)));
    return NH.casa.plantillasPara(elemento).filter((p) => !ya.has(NH.util.normalizeText(p.titulo)));
  }, [revisiones, elemento]);
  const suyas = useMemo(() => incidencias.filter((i) => i.elementoId === elemento.id)
    .sort((a, b) => Number(NH.casa.estaAbierta(b)) - Number(NH.casa.estaAbierta(a)) || String(b.fecha || '').localeCompare(String(a.fecha || ''))), [incidencias, elemento.id]);
  const detalle = [elemento.marcaModelo, elemento.ubicacion, elemento.categoria].filter(Boolean);

  const desdePlantilla = (p) => { setPlantillas(false); setTarea(NH.casa.tareaDesdePlantilla(p, elemento, hoy)); };
  const aMedida = () => { setPlantillas(false); setTarea({ area: 'casa', elementoId: elemento.id, responsable: 'ambos', prioridad: 'conveniente', fecha: hoy }); };

  return html`<${Hoja} abierta=${true} titulo=${elemento.nombre} onCerrar=${onCerrar}
    pie=${html`<${Boton} icono="editar" onClick=${onEditar}>Editar<//>`}>
    <div class="casa-ficha">
      ${detalle.length > 0 && html`<p class="texto-2">${detalle.join(', ')}</p>`}
      <p class=${'casa-garantia' + (g.vigente ? ' casa-garantia--vigente' : '')}>${NH.casa.etiquetaGarantia(g)}${elemento.garantiaHasta && html` <span class="texto-2">(hasta el ${fechaCorta(elemento.garantiaHasta, hoy)})</span>`}</p>
      ${(elemento.manualUrl || elemento.facturaUrl) && html`<p class="casa-enlaces">
        <${EnlaceExterno} href=${elemento.manualUrl}>Manual<//><${EnlaceExterno} href=${elemento.facturaUrl}>Factura<//></p>`}
      ${elemento.notas && html`<p>${elemento.notas}</p>`}

      <section class="bloque" aria-labelledby="ficha-revisiones">
        <div class="bloque__cabecera"><h3 id="ficha-revisiones">Revisiones</h3>
          <${Boton} tipo="texto" icono="plus" onClick=${() => setPlantillas((v) => !v)} aria-expanded=${plantillas ? 'true' : 'false'}>Añadir revisión<//></div>
        ${plantillas && html`<div class="pozo casa-plantillas">
          <p class="texto-2">Las frecuencias son orientativas: manda el manual del aparato. Podrás cambiarlas antes de guardar.</p>
          <ul class="filas">${propuestas.map((p) => html`<li><button type="button" class="fila fila--boton" onClick=${() => desdePlantilla(p)}>
            <span class="fila__principal"><span class="fila__titulo">${p.titulo}</span>
              <span class="fila__meta">${NH.tareas.etiquetaRepetir(p.repetir).split(',')[0]}, orientativa</span></span></button></li>`)}</ul>
          <${Boton} tipo="texto" onClick=${aMedida}>Otra revisión a medida<//>
        </div>`}
        ${revisiones.length === 0 && !plantillas && html`<p class="texto-2">Sin revisiones. Añade las que necesite este elemento y te avisarán cuando toquen.</p>`}
        ${revisiones.length > 0 && html`<ul class="filas">${revisiones.map((r) => html`<li><button type="button" class="fila fila--boton" onClick=${() => setTarea(r)}>
          <span class="fila__principal"><span class="fila__titulo">${r.titulo}</span>
            <span class="fila__meta">${NH.tareas.textoPlazo(r.fecha, hoy) || (r.fecha ? fechaCorta(r.fecha, hoy) : 'Sin fecha')}${NH.tareas.etiquetaRepetir(r.repetir) ? `, ${NH.tareas.etiquetaRepetir(r.repetir).toLowerCase()}` : ''}</span></span></button></li>`)}</ul>`}
      </section>

      <section class="bloque" aria-labelledby="ficha-incidencias">
        <div class="bloque__cabecera"><h3 id="ficha-incidencias">Incidencias</h3>
          <a class="btn btn--texto" href=${`#/casa/incidencias?nuevo=${elemento.id}`} onClick=${onCerrar}>Nueva incidencia</a></div>
        ${suyas.length === 0 ? html`<p class="texto-2">Sin incidencias.</p>` : html`<ul class="filas">${suyas.map((i) => html`<li><div class="fila">
          <span class="fila__principal"><span class="fila__titulo">${i.titulo}</span>
            <span class="fila__meta">${i.fecha ? fechaCorta(i.fecha, hoy) : ''}${NH.casa.estaAbierta(i) ? ', abierta' : ', resuelta'}</span></span></div></li>`)}</ul>`}
      </section>
    </div>
  <//>
  <${EditorTarea} inicial=${tarea} adultos=${adultos} onCerrar=${() => setTarea(null)} />`;
}

/** Casa › Elementos: aparatos e instalaciones con su garantía, revisiones e incidencias. */
export function Elementos({ query }) {
  const elementos = useTabla('Elementos');
  const sync = useEstadoSync();
  const hoy = hoyMadrid();
  const NH = globalThis.NH;
  const [sel, setSel] = useState(null);       // id de la ficha abierta
  const [ed, setEd] = useState(null);         // formulario de alta o edición
  const [borrando, setBorrando] = useState(null);
  const tareas = useTabla('Tareas');
  const ordenados = useMemo(() => [...elementos].sort(porNombre), [elementos]);
  const elegido = elementos.find((e) => e.id === sel) || null;

  const borrar = () => {
    tareas.filter((t) => t.area === 'casa' && t.elementoId === borrando.id).forEach((t) => cambiar('Tareas', t.id, { elementoId: '' }));
    eliminar('Elementos', borrando.id);
    setBorrando(null); setSel(null);
  };

  if (elementos.length === 0) {
    const fase = faseCarga(false, sync);
    if (fase === 'cargando') return html`<${Cargando} filas=${3} etiqueta="Cargando los elementos" />`;
    if (fase === 'error' || fase === 'sin_sesion') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    return html`<${Vacio} titulo="Todavía no hay elementos"
      texto="Apunta la caldera, el aire acondicionado, los electrodomésticos grandes… Con su garantía, su manual y sus revisiones a mano."
      accion=${html`<${Boton} tipo="primario" icono="plus" onClick=${() => setEd(vacio())}>Añadir un elemento<//>`} />
      ${ed && html`<${EditorElemento} inicial=${ed} onCerrar=${() => setEd(null)} />`}`;
  }

  return html`<div class="casa-seccion">
    <div class="casa-barra"><${Boton} tipo="primario" icono="plus" onClick=${() => setEd(vacio())}>Nuevo elemento<//></div>
    <ul class="filas">
      ${ordenados.map((e) => {
        const g = NH.casa.garantia(e, hoy);
        return html`<li><button type="button" class="fila fila--boton" onClick=${() => setSel(e.id)}>
          <span class="fila__principal"><span class="fila__titulo">${e.nombre}</span>
            <span class="fila__meta">${[e.ubicacion, e.categoria].filter(Boolean).join(', ') || NH.casa.etiquetaGarantia(g)}</span></span>
          ${g.vigente && html`<span class="marca">En garantía</span>`}
        </button></li>`;
      })}
    </ul>
    ${elegido && !ed && html`<${Ficha} key=${elegido.id} elemento=${elegido} hoy=${hoy} onCerrar=${() => setSel(null)} onEditar=${() => setEd(desde(elegido))} />`}
    ${ed && html`<${EditorElemento} key=${ed.id || 'nuevo'} inicial=${ed} onCerrar=${() => setEd(null)} onBorrar=${() => { setBorrando(elementos.find((e) => e.id === ed.id)); setEd(null); }} />`}
    <${Hoja} abierta=${!!borrando} titulo=${borrando ? `Eliminar ${borrando.nombre}` : ''} onCerrar=${() => setBorrando(null)}
      pie=${html`<${Boton} onClick=${() => setBorrando(null)}>Cancelar<//><${Boton} class="casa-peligro" icono="basura" onClick=${borrar}>Eliminar<//>`}>
      <p>Se quita de la lista. Sus revisiones seguirán como tareas, sin estar ligadas a él, y sus incidencias se conservan.</p>
    <//>
  </div>`;
}
