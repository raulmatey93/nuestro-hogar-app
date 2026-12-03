// Hoja de alta y edición de un evento del calendario familiar.
import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Interruptor } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { Icono } from '../ui/icons.js';
import { useTabla, actorActual } from '../store.js';
import { guardarEvento, borrarEvento } from './agenda-datos.js';

const agenda = () => globalThis.NH.agenda;

export const TIPOS = [
  { id: 'cita', etiqueta: 'Cita' },
  { id: 'salud', etiqueta: 'Salud' },
  { id: 'bebe', etiqueta: 'Bebé' },
  { id: 'familia', etiqueta: 'Familia' },
  { id: 'casa', etiqueta: 'Casa' },
  { id: 'trabajo', etiqueta: 'Trabajo' },
  { id: 'otro', etiqueta: 'Otro' },
];

// Nombres de los colores de Google Calendar (colorId 1 a 11). Se aplican en Google Calendar; la app no los pinta.
const COLORES = [
  ['1', 'Lavanda'], ['2', 'Salvia'], ['3', 'Uva'], ['4', 'Flamenco'], ['5', 'Plátano'], ['6', 'Mandarina'],
  ['7', 'Pavo real'], ['8', 'Grafito'], ['9', 'Arándano'], ['10', 'Albahaca'], ['11', 'Tomate'],
];

/** Hora de Madrid como 'YYYY-MM-DDTHH:MM', sin segundos. */
const ahoraLocal = (ahora = new Date()) => agenda().msALocal(ahora.getTime());

/** Valores iniciales de un alta en `fecha`: la próxima hora en punto si es hoy, o las 09:00. */
function nuevoEvento(fecha, hoyIso, personas) {
  let inicio = `${fecha}T09:00`;
  if (fecha === hoyIso) {
    const ahora = ahoraLocal();
    const hora = Math.min(23, Number(ahora.slice(11, 13)) + 1);
    inicio = `${fecha}T${String(hora).padStart(2, '0')}:00`;
  }
  const actor = actorActual();
  return {
    id: '', titulo: '', inicio, fin: agenda().msALocal(agenda().localAMs(inicio) + 3600000), todoElDia: false,
    persona: actor && personas.some((p) => p.id === actor) ? actor : 'comun', responsable: '', tipo: 'cita',
    lugar: '', notas: '', enlaces: [], documentoId: '', colorId: '',
  };
}

function Selector({ etiqueta, valor, onCambio, opciones, error, vacio }) {
  const id = `agenda-${etiqueta.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return html`<div class="campo">
    <label class="campo__etiqueta" for=${id}>${etiqueta}</label>
    <select id=${id} class="campo__control" value=${valor} aria-invalid=${error ? 'true' : null}
      onChange=${(e) => onCambio(e.currentTarget.value)}>
      ${vacio !== undefined && html`<option value="" selected=${valor === ''}>${vacio}</option>`}
      ${opciones.map(([v, t]) => html`<option value=${v} selected=${valor === v}>${t}</option>`)}
    </select>
    <p class=${'campo__ayuda' + (error ? ' campo__ayuda--error' : '')} aria-live="polite">${error || ''}</p>
  </div>`;
}

/**
 * evento: el que se edita (con id), o null. fechaInicial: día del alta. Si `abierta` es false no pinta nada.
 * onGuardado({ evento, conflictos, borrado }) avisa al padre.
 */
export function EventoHoja({ abierta, evento, fechaInicial, hoyIso, onCerrar, onGuardado }) {
  const personas = useTabla('Personas');
  const documentos = useTabla('Documentos');
  const [f, setF] = useState(null);
  const [enlacesTexto, setEnlacesTexto] = useState('');
  const [errores, setErrores] = useState({});
  const [general, setGeneral] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);

  useEffect(() => {
    if (!abierta) return;
    const base = evento ? { ...evento } : nuevoEvento(fechaInicial || hoyIso, hoyIso, personas);
    setF(base);
    setEnlacesTexto((base.enlaces || []).join('\n'));
    setErrores({}); setGeneral(''); setOcupado(false); setConfirmarBorrado(false);
  }, [abierta, evento && evento.id, fechaInicial]);

  const adultos = useMemo(() => personas.filter((p) => p.rol === 'adulto'), [personas]);
  const opcionesPersona = useMemo(() => [['comun', 'Común'], ...personas.map((p) => [p.id, p.nombre])], [personas]);
  const opcionesDocs = useMemo(() => documentos.filter((d) => d.titulo).map((d) => [d.id, d.titulo]), [documentos]);

  if (!f) return html`<${Hoja} abierta=${false} onCerrar=${onCerrar} />`;
  const poner = (campos) => setF((x) => ({ ...x, ...campos }));

  const cambiarTodoElDia = (todo) => {
    if (todo === f.todoElDia) return;
    if (todo) {
      poner({ todoElDia: true, inicio: f.inicio.slice(0, 10), fin: (f.fin || f.inicio).slice(0, 10) });
    } else {
      const inicio = `${f.inicio.slice(0, 10)}T09:00`;
      poner({ todoElDia: false, inicio, fin: agenda().msALocal(agenda().localAMs(inicio) + 3600000) });
    }
  };

  // Al mover el inicio se mueve también el fin, para conservar la duración.
  const cambiarInicio = (valor) => {
    const A = agenda();
    if (f.todoElDia) {
      const dias = A.esFecha(f.inicio) && A.esFecha(f.fin) ? A.diasEntre(f.inicio, f.fin) : 0;
      poner({ inicio: valor, fin: A.esFecha(valor) ? A.sumarDias(valor, Math.max(0, dias)) : f.fin });
      return;
    }
    const antes = A.localAMs(f.inicio);
    const dur = A.localAMs(f.fin) - antes;
    const ahora = A.localAMs(valor);
    poner({ inicio: valor, fin: Number.isFinite(ahora) && Number.isFinite(dur) && dur > 0 ? A.msALocal(ahora + dur) : f.fin });
  };

  const guardar = async (e) => {
    e.preventDefault();
    const entrada = { ...f, enlaces: enlacesTexto.split('\n').map((l) => l.trim()).filter(Boolean) };
    const r = agenda().validar(entrada, personas);
    setErrores(r.errores);
    setGeneral('');
    if (!r.ok) return;
    setOcupado(true);
    try {
      const res = await guardarEvento(r.evento);
      onGuardado({ evento: res.evento, conflictos: res.conflictos || [], borrado: false });
    } catch (error) {
      setGeneral(error && error.red ? 'Sin conexión: el evento no se ha guardado. Inténtalo cuando vuelva.' : (error && error.message) || 'No se ha podido guardar el evento.');
      if (error && error.code === 'datos_invalidos') setErrores({});
    } finally {
      setOcupado(false);
    }
  };

  const borrar = async () => {
    setOcupado(true); setGeneral('');
    try {
      await borrarEvento(f.id);
      onGuardado({ evento: f, conflictos: [], borrado: true });
    } catch (error) {
      setGeneral(error && error.red ? 'Sin conexión: el evento no se ha borrado.' : (error && error.message) || 'No se ha podido borrar el evento.');
      setConfirmarBorrado(false);
    } finally {
      setOcupado(false);
    }
  };

  const tipoCampo = f.todoElDia ? 'date' : 'datetime-local';
  const pie = html`<div class="formulario__acciones">
    <${Boton} tipo="primario" type="submit" form="form-evento" ocupado=${ocupado} disabled=${ocupado}>${f.id ? 'Guardar cambios' : 'Guardar evento'}<//>
    ${f.id && !confirmarBorrado && html`<${Boton} tipo="texto" icono="basura" disabled=${ocupado} onClick=${() => setConfirmarBorrado(true)}>Borrar<//>`}
    ${f.id && confirmarBorrado && html`<${Boton} tipo="secundario" icono="basura" ocupado=${ocupado} onClick=${borrar}>Sí, borrar el evento<//>
      <${Boton} tipo="texto" disabled=${ocupado} onClick=${() => setConfirmarBorrado(false)}>No borrar<//>`}
  </div>`;

  return html`<${Hoja} abierta=${abierta} titulo=${f.id ? 'Editar evento' : 'Nuevo evento'} onCerrar=${onCerrar} pie=${pie}>
    <form id="form-evento" class="formulario" onSubmit=${guardar} noValidate>
      ${general && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />${general}</p>`}
      <${Campo} etiqueta="Título" value=${f.titulo} error=${errores.titulo} maxLength="120" autocomplete="off"
        onInput=${(e) => poner({ titulo: e.currentTarget.value })} />
      <${Interruptor} etiqueta="Todo el día" marcado=${f.todoElDia} onCambio=${cambiarTodoElDia} />
      <div class="formulario__par">
        <${Campo} etiqueta=${f.todoElDia ? 'Desde' : 'Empieza'} type=${tipoCampo} value=${f.inicio} error=${errores.inicio}
          onInput=${(e) => cambiarInicio(e.currentTarget.value)} />
        <${Campo} etiqueta=${f.todoElDia ? 'Hasta' : 'Termina'} type=${tipoCampo} value=${f.fin} error=${errores.fin}
          onInput=${(e) => poner({ fin: e.currentTarget.value })} />
      </div>
      <div class="formulario__par">
        <${Selector} etiqueta="Para quién" valor=${f.persona} opciones=${opcionesPersona} error=${errores.persona}
          onCambio=${(v) => poner({ persona: v })} />
        <${Selector} etiqueta="Responsable" valor=${f.responsable} vacio="Sin responsable"
          opciones=${adultos.map((p) => [p.id, p.nombre])} error=${errores.responsable}
          onCambio=${(v) => poner({ responsable: v })} />
      </div>
      <${Selector} etiqueta="Tipo" valor=${f.tipo} opciones=${TIPOS.map((t) => [t.id, t.etiqueta])} error=${errores.tipo}
        onCambio=${(v) => poner({ tipo: v })} />
      <${Campo} etiqueta="Dirección" value=${f.lugar} error=${errores.lugar} maxLength="200" autocomplete="off"
        onInput=${(e) => poner({ lugar: e.currentTarget.value })} />
      <${Campo} etiqueta="Notas" multilinea value=${f.notas} error=${errores.notas} maxLength="2000"
        onInput=${(e) => poner({ notas: e.currentTarget.value })} />
      <${Campo} etiqueta="Enlaces" multilinea value=${enlacesTexto} error=${errores.enlaces}
        ayuda="Uno por línea, empezando por https://" onInput=${(e) => setEnlacesTexto(e.currentTarget.value)} />
      ${opcionesDocs.length > 0 && html`<${Selector} etiqueta="Documento" valor=${f.documentoId} vacio="Ninguno"
        opciones=${opcionesDocs} error=${errores.documentoId} onCambio=${(v) => poner({ documentoId: v })} />`}
      <${Selector} etiqueta="Color en Google Calendar" valor=${f.colorId} vacio="Sin color" opciones=${COLORES}
        error=${errores.colorId} onCambio=${(v) => poner({ colorId: v })} />
    </form>
  <//>`;
}
