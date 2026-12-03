// Hoja de alta y edición de una tarea (también la usan las revisiones de Casa, con `inicial` ya rellenado).
import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip, Interruptor } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { useTabla, cambiar, insertar, eliminar } from '../store.js';
import { PRIORIDADES } from './tareas-comun.js';

const UNIDADES = [
  { clave: 'dia', uno: 'día', varios: 'días' },
  { clave: 'semana', uno: 'semana', varios: 'semanas' },
  { clave: 'mes', uno: 'mes', varios: 'meses' },
  { clave: 'anio', uno: 'año', varios: 'años' },
];

function aFormulario(t) {
  const NH = globalThis.NH;
  const rep = NH.tareas.normalizarRepetir(t.repetir);
  return {
    id: t.id || null, titulo: t.titulo || '', responsable: t.responsable || 'ambos', prioridad: t.prioridad || 'conveniente',
    fecha: t.fecha || '', repite: !!rep, cada: String(rep ? rep.cada : 1), unidad: rep ? rep.unidad : 'semana',
    desde: rep ? rep.desde : 'completada', checklist: NH.tareas.leerChecklist(t).map((x) => x.texto).join('\n'),
    notas: t.notas || '', area: t.area || 'hogar', elementoId: t.elementoId || '', pausadaHasta: t.pausadaHasta || '',
    estado: t.estado || 'pendiente', original: t,
  };
}

/** `inicial`: campos de la tarea (con `id` si se edita); null cierra la hoja. */
export function EditorTarea({ inicial, adultos, onCerrar, onGuardada }) {
  const NH = globalThis.NH;
  const elementos = useTabla('Elementos');
  const [f, setF] = useState(null);
  const [error, setError] = useState(null);
  const [confirmando, setConfirmando] = useState(false);
  useEffect(() => { setF(inicial ? aFormulario(inicial) : null); setError(null); setConfirmando(false); }, [inicial]);
  const ordenados = useMemo(() => [...elementos].sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es')), [elementos]);

  const poner = (k) => (v) => { setError(null); setF((p) => ({ ...p, [k]: v })); };
  const texto = (k) => (e) => poner(k)(e.currentTarget.value);
  const errorDe = (campo) => (error && error.campo === campo ? error.msg : '');

  const elegirElemento = (e) => {
    const id = e.currentTarget.value;
    setError(null);
    setF((p) => ({ ...p, elementoId: id, area: id && p.area === 'hogar' ? 'casa' : p.area }));
  };

  const guardar = () => {
    const titulo = f.titulo.trim();
    if (!titulo) { setError({ campo: 'titulo', msg: 'La tarea necesita un título.' }); return; }
    let repetir = null;
    if (f.repite) {
      const cada = Number(f.cada);
      if (!Number.isInteger(cada) || cada < 1) { setError({ campo: 'cada', msg: 'Escribe cada cuánto se repite, con un número entero desde 1.' }); return; }
      if (!f.fecha) { setError({ campo: 'fecha', msg: 'Una tarea que se repite necesita la fecha de la primera vez.' }); return; }
      repetir = { cada, unidad: f.unidad, desde: f.desde };
    }
    const previos = new Map(NH.tareas.leerChecklist(f.original).map((x) => [x.texto, x.hecho]));
    const checklist = f.checklist.split('\n').map((l) => l.trim()).filter(Boolean)
      .map((t) => ({ texto: t, hecho: previos.get(t) === true }));
    const campos = {
      titulo, responsable: f.responsable, prioridad: f.prioridad, fecha: f.fecha || null, repetir, checklist,
      notas: f.notas.trim(), area: f.area, elementoId: f.elementoId || '', pausadaHasta: f.pausadaHasta || null, estado: f.estado,
    };
    const id = f.id || insertar('Tareas', campos);
    if (f.id) cambiar('Tareas', f.id, campos);
    if (onGuardada) onGuardada(id);
    onCerrar();
  };

  const borrar = () => { eliminar('Tareas', f.id); onCerrar(); };
  const n = Number(f && f.cada) === 1;

  if (confirmando && f) {
    return html`<${Hoja} abierta=${true} titulo=${`Eliminar ${f.titulo || 'la tarea'}`} onCerrar=${() => setConfirmando(false)}
      pie=${html`<${Boton} onClick=${() => setConfirmando(false)}>Cancelar<//><${Boton} class="tareas-peligro" icono="basura" onClick=${borrar}>Eliminar<//>`}>
      <p>Se quita de la lista. Lo que ya anotaste como hecho se conserva en el historial.</p>
    <//>`;
  }

  return html`<${Hoja} abierta=${!!f} titulo=${f && f.id ? 'Editar tarea' : 'Nueva tarea'} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    ${f && html`<div class="tareas-hoja">
      <${Campo} etiqueta="Qué hay que hacer" name="tarea-titulo" value=${f.titulo} onInput=${texto('titulo')} autocomplete="off" error=${errorDe('titulo')} />

      <div class="campo"><span class="campo__etiqueta">Responsable</span>
        <div class="chips" role="group" aria-label="Responsable">
          <${Chip} activo=${f.responsable === 'ambos'} onClick=${() => poner('responsable')('ambos')}>Ambos<//>
          ${adultos.map((p) => html`<${Chip} activo=${f.responsable === p.id} onClick=${() => poner('responsable')(p.id)}>${p.nombre}<//>`)}
        </div>
        <p class="campo__ayuda">Cualquiera puede marcarla como hecha.</p></div>

      <div class="campo"><span class="campo__etiqueta">Prioridad</span>
        <div class="chips" role="group" aria-label="Prioridad">
          ${PRIORIDADES.map((p) => html`<${Chip} activo=${f.prioridad === p.clave} onClick=${() => poner('prioridad')(p.clave)}>${p.etiqueta}<//>`)}
        </div>
        <p class="campo__ayuda">Solo las urgentes avisan en Hoy cuando llega su fecha.</p></div>

      <${Campo} etiqueta=${f.repite ? 'Fecha de la primera vez' : 'Fecha'} name="tarea-fecha" type="date" value=${f.fecha} onInput=${texto('fecha')} error=${errorDe('fecha')} />

      <div class="tareas-repetir">
        <${Interruptor} etiqueta="Se repite" marcado=${f.repite} onCambio=${poner('repite')} />
        ${f.repite && html`<div class="tareas-repetir__cuerpo">
          <div class="tareas-repetir__cada">
            <${Campo} etiqueta="Cada" name="tarea-cada" type="number" inputmode="numeric" min="1" step="1" value=${f.cada} onInput=${texto('cada')} error=${errorDe('cada')} />
            <div class="campo"><span class="campo__etiqueta">Unidad</span>
              <div class="chips" role="group" aria-label="Unidad">
                ${UNIDADES.map((u) => html`<${Chip} activo=${f.unidad === u.clave} onClick=${() => poner('unidad')(u.clave)}>${n ? u.uno : u.varios}<//>`)}
              </div></div>
          </div>
          <div class="campo"><span class="campo__etiqueta">Contar desde</span>
            <div class="chips" role="group" aria-label="Contar desde">
              <${Chip} activo=${f.desde === 'completada'} onClick=${() => poner('desde')('completada')}>Desde que se hace<//>
              <${Chip} activo=${f.desde === 'fija'} onClick=${() => poner('desde')('fija')}>En fecha fija<//>
            </div>
            <p class="campo__ayuda">${f.desde === 'fija'
              ? 'Sigue el calendario original: si se retrasa, la siguiente no se desplaza.'
              : 'La siguiente vez se cuenta desde el día en que la haces.'}</p></div>
        </div>`}
      </div>

      <${Campo} etiqueta="Checklist" name="tarea-checklist" multilinea=${true} value=${f.checklist} onInput=${texto('checklist')}
        ayuda="Un paso por línea. Se desmarcan solos cuando la tarea se repite." />
      <${Campo} etiqueta="Notas" name="tarea-notas" multilinea=${true} value=${f.notas} onInput=${texto('notas')} />

      <div class="campo"><span class="campo__etiqueta">Área</span>
        <div class="chips" role="group" aria-label="Área">
          ${NH.tareas.AREAS.map((a) => html`<${Chip} activo=${f.area === a.clave} onClick=${() => poner('area')(a.clave)}>${a.etiqueta}<//>`)}
        </div></div>

      ${ordenados.length > 0 && html`<div class="campo">
        <label class="campo__etiqueta" for="tarea-elemento">Elemento de la casa</label>
        <select id="tarea-elemento" class="campo__control" value=${f.elementoId} onChange=${elegirElemento}>
          <option value="" selected=${!f.elementoId}>Ninguno</option>
          ${ordenados.map((e) => html`<option value=${e.id} selected=${f.elementoId === e.id}>${e.nombre}</option>`)}
        </select></div>`}

      <${Campo} etiqueta="Pausar hasta" name="tarea-pausa" type="date" value=${f.pausadaHasta} onInput=${texto('pausadaHasta')}
        ayuda="Hasta esa fecha no aparece en Hoy ni avisa. Déjalo vacío para no pausarla." />

      ${f.id && html`<${Boton} tipo="texto" icono="basura" class="tareas-peligro" onClick=${() => setConfirmando(true)}>Eliminar tarea<//>`}
    </div>`}
  <//>`;
}
