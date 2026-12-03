// Piezas compartidas por Tareas, Hoy y Casa: personas, ausencia, completar con «Deshacer» y selectores.
import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Aviso } from '../ui/states.js';
import { useTabla, cambiar, insertar, eliminar, actorActual } from '../store.js';

export const PRIORIDADES = [
  { clave: 'urgente', etiqueta: 'Urgente' },
  { clave: 'conveniente', etiqueta: 'Conveniente' },
  { clave: 'opcional', etiqueta: 'Opcional' },
];

const porNombre = (a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');

/** Personas adultas (las que pueden ser responsables). */
export function useAdultos() {
  const personas = useTabla('Personas');
  return useMemo(() => personas.filter((p) => p.rol === 'adulto').sort(porNombre), [personas]);
}

/** Valor del ajuste `ausencia` ({desde, hasta}) o null. */
export function useAusencia() {
  const ajustes = useTabla('Ajustes');
  return useMemo(() => {
    const fila = ajustes.find((a) => a.id === 'ausencia');
    return fila ? fila.valor : null;
  }, [ajustes]);
}

export function nombreResponsable(responsable, adultos) {
  if (!responsable || responsable === 'ambos') return 'Ambos';
  const p = adultos.find((a) => a.id === responsable);
  return p ? p.nombre : 'Sin asignar';
}

/**
 * Hace la tarea: actualiza la MISMA fila (nunca crea copias) y anota el historial.
 * Devuelve la función que lo deshace (vuelve a los valores de antes y quita la anotación).
 */
export function completarTarea(tarea, hoy, nota = '') {
  const { cambios, historial } = globalThis.NH.tareas.completar(tarea, { hoy, personaId: actorActual() || '', nota });
  const previo = {
    fecha: tarea.fecha || null, ultimaVez: tarea.ultimaVez || null, estado: tarea.estado || 'pendiente',
    checklist: globalThis.NH.tareas.leerChecklist(tarea),
  };
  cambiar('Tareas', tarea.id, cambios);
  const idHistorial = insertar('HistorialTareas', historial);
  return () => { cambiar('Tareas', tarea.id, previo); eliminar('HistorialTareas', idHistorial); };
}

/** «Saltar esta vez»: siguiente fecha sin anotar historial. Devuelve el deshacer, o null si es puntual. */
export function saltarTarea(tarea, hoy) {
  const r = globalThis.NH.tareas.saltar(tarea, hoy);
  if (!r) return null;
  const previo = { fecha: tarea.fecha || null, checklist: globalThis.NH.tareas.leerChecklist(tarea) };
  cambiar('Tareas', tarea.id, r.cambios);
  return () => cambiar('Tareas', tarea.id, previo);
}

/** Aviso flotante con «Deshacer» que se retira solo a los 6 s. */
export function useDeshacer() {
  const [u, setU] = useState(null);
  useEffect(() => {
    if (!u) return undefined;
    const t = setTimeout(() => setU(null), 6000);
    return () => clearTimeout(t);
  }, [u]);
  const mostrar = (texto, deshacer) => setU({ texto, deshacer });
  const aviso = u ? html`<${Aviso} texto=${u.texto} accion="Deshacer" onAccion=${() => { u.deshacer(); setU(null); }} />` : null;
  return [aviso, mostrar];
}
