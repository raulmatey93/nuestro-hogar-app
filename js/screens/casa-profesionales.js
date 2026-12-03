import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar, insertar, cambiar, eliminar } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { porNombre } from './casa-comun.js';

const esEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());
const soloTelefono = (s) => String(s || '').replace(/[^\d+]/g, '');
const esTelefono = (s) => soloTelefono(s).replace(/\D/g, '').length >= 6;

const formulario = (p) => ({
  id: p ? p.id : null, nombre: p ? p.nombre || '' : '', oficio: p ? p.oficio || '' : '', telefono: p ? p.telefono || '' : '',
  email: p ? p.email || '' : '', notas: p ? p.notas || '' : '', valoracion: p && typeof p.valoracion === 'number' ? p.valoracion : 0,
});

/** Casa › Profesionales: gente de confianza con enlaces para llamar y escribir. */
export function Profesionales() {
  const profesionales = useTabla('Profesionales');
  const sync = useEstadoSync();
  const [f, setF] = useState(null);
  const [error, setError] = useState(null);
  const [borrando, setBorrando] = useState(null);
  const ordenados = useMemo(() => [...profesionales].sort(porNombre), [profesionales]);

  const poner = (k) => (v) => { setError(null); setF((p) => ({ ...p, [k]: v })); };
  const texto = (k) => (e) => poner(k)(e.currentTarget.value);
  const errorDe = (c) => (error && error.campo === c ? error.msg : '');

  const guardar = () => {
    const nombre = f.nombre.trim();
    if (!nombre) { setError({ campo: 'nombre', msg: 'Apunta un nombre o el de la empresa.' }); return; }
    if (f.telefono.trim() && !esTelefono(f.telefono)) { setError({ campo: 'telefono', msg: 'Escribe un teléfono con al menos 6 cifras.' }); return; }
    if (f.email.trim() && !esEmail(f.email)) { setError({ campo: 'email', msg: 'Escribe un correo como nombre@example.com.' }); return; }
    const campos = {
      nombre, oficio: f.oficio.trim(), telefono: f.telefono.trim(), email: f.email.trim(), notas: f.notas.trim(),
      valoracion: f.valoracion || null,
    };
    if (f.id) cambiar('Profesionales', f.id, campos); else insertar('Profesionales', campos);
    setF(null);
  };
  const borrar = () => { eliminar('Profesionales', borrando.id); setBorrando(null); };

  const hojas = html`<${Hoja} abierta=${!!f} titulo=${f && f.id ? 'Editar profesional' : 'Nuevo profesional'} onCerrar=${() => setF(null)}
    pie=${html`<${Boton} onClick=${() => setF(null)}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    ${f && html`<div class="casa-hoja">
      <${Campo} etiqueta="Nombre" name="pro-nombre" value=${f.nombre} onInput=${texto('nombre')} autocomplete="off" error=${errorDe('nombre')} />
      <${Campo} etiqueta="Oficio" name="pro-oficio" value=${f.oficio} onInput=${texto('oficio')} autocomplete="off" ayuda="Fontanero, electricista, técnico de la caldera…" />
      <div class="casa-hoja__par">
        <${Campo} etiqueta="Teléfono" name="pro-telefono" type="tel" inputmode="tel" value=${f.telefono} onInput=${texto('telefono')} autocomplete="off" error=${errorDe('telefono')} />
        <${Campo} etiqueta="Correo" name="pro-email" type="email" inputmode="email" value=${f.email} onInput=${texto('email')} autocomplete="off" error=${errorDe('email')} />
      </div>
      <div class="campo"><span class="campo__etiqueta">Valoración</span>
        <div class="chips" role="group" aria-label="Valoración">
          <${Chip} activo=${f.valoracion === 0} onClick=${() => poner('valoracion')(0)}>Sin valorar<//>
          ${[1, 2, 3, 4, 5].map((n) => html`<${Chip} activo=${f.valoracion === n} onClick=${() => poner('valoracion')(n)}>${n} de 5<//>`)}
        </div></div>
      <${Campo} etiqueta="Notas" name="pro-notas" multilinea=${true} value=${f.notas} onInput=${texto('notas')} />
      ${f.id && html`<${Boton} tipo="texto" icono="basura" class="casa-peligro" onClick=${() => { setBorrando(profesionales.find((p) => p.id === f.id)); setF(null); }}>Eliminar profesional<//>`}
    </div>`}
  <//>
  <${Hoja} abierta=${!!borrando} titulo=${borrando ? `Eliminar ${borrando.nombre}` : ''} onCerrar=${() => setBorrando(null)}
    pie=${html`<${Boton} onClick=${() => setBorrando(null)}>Cancelar<//><${Boton} class="casa-peligro" icono="basura" onClick=${borrar}>Eliminar<//>`}>
    <p>Se quita de la lista. Las incidencias en las que aparece se conservan, sin su nombre.</p>
  <//>`;

  if (profesionales.length === 0) {
    const fase = faseCarga(false, sync);
    if (fase === 'cargando') return html`<${Cargando} filas=${3} etiqueta="Cargando los profesionales" />`;
    if (fase === 'error' || fase === 'sin_sesion') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    return html`<${Vacio} titulo="Todavía no hay profesionales"
      texto="Apunta a quien os ha arreglado algo bien: fontanero, electricista, técnico de la caldera. Tendrás su teléfono a un toque."
      accion=${html`<${Boton} tipo="primario" icono="plus" onClick=${() => setF(formulario(null))}>Añadir un profesional<//>`} />${hojas}`;
  }

  return html`<div class="casa-seccion">
    <div class="casa-barra"><${Boton} tipo="primario" icono="plus" onClick=${() => setF(formulario(null))}>Nuevo profesional<//></div>
    <ul class="filas">
      ${ordenados.map((p) => html`<li key=${p.id} class="casa-fila">
        <button type="button" class="casa-fila__cuerpo" onClick=${() => { setError(null); setF(formulario(p)); }}>
          <span class="fila__principal"><span class="fila__titulo">${p.nombre}</span>
            <span class="casa-meta">
              ${p.oficio && html`<span>${p.oficio}</span>`}
              ${typeof p.valoracion === 'number' && p.valoracion > 0 && html`<span class="num">Valoración ${p.valoracion} de 5</span>`}
            </span></span>
        </button>
        ${esTelefono(p.telefono) && html`<a class="btn btn--icono" href=${`tel:${soloTelefono(p.telefono)}`} aria-label=${`Llamar a ${p.nombre}`}><${Icono} nombre="telefono" tam=${18} /></a>`}
        ${esEmail(p.email) && html`<a class="btn btn--icono" href=${`mailto:${p.email.trim()}`} aria-label=${`Escribir a ${p.nombre}`}><${Icono} nombre="correo" tam=${18} /></a>`}
      </li>`)}
    </ul>
    ${hojas}
  </div>`;
}
