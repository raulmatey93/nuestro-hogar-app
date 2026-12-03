import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip, Interruptor } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar, insertar, cambiar, eliminar } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { fechaCorta, hoyMadrid } from '../lib/dates.js';
import { euros } from '../lib/format.js';
import { parsearPrecio } from '../lib/compra.js';
import { navegar } from '../router.js';
import { EnlaceExterno, porNombre } from './casa-comun.js';

const numATexto = (n) => (typeof n === 'number' ? String(n).replace('.', ',') : '');

function formularioDe(i, hoy, elementoId = '') {
  return {
    id: i ? i.id : null, elementoId: i ? i.elementoId || '' : elementoId, titulo: i ? i.titulo || '' : '',
    fecha: i ? i.fecha || hoy : hoy, estado: i ? (i.estado || 'abierta') : 'abierta', profesionalId: i ? i.profesionalId || '' : '',
    presupuesto: i ? numATexto(i.presupuesto) : '', coste: i ? numATexto(i.coste) : '', enGarantia: i ? !!i.enGarantia : false,
    resueltaEn: i ? i.resueltaEn || '' : '', notas: i ? i.notas || '' : '', garantiaTocada: !!i,
  };
}

/** Casa › Incidencias: abiertas y resueltas; al elegir el elemento se ve si está en garantía. */
export function Incidencias({ query }) {
  const incidencias = useTabla('Incidencias');
  const elementos = useTabla('Elementos');
  const profesionales = useTabla('Profesionales');
  const sync = useEstadoSync();
  const hoy = hoyMadrid();
  const NH = globalThis.NH;
  const [f, setF] = useState(null);
  const [error, setError] = useState(null);
  const [borrando, setBorrando] = useState(null);

  const pedirNuevo = query && query.get('nuevo');
  useEffect(() => {
    if (!pedirNuevo) return;
    setF(formularioDe(null, hoy, pedirNuevo === '1' ? '' : pedirNuevo));
    navegar('/casa/incidencias', { reemplazar: true });
  }, [pedirNuevo]);

  const elementosOrd = useMemo(() => [...elementos].sort(porNombre), [elementos]);
  const profesionalesOrd = useMemo(() => [...profesionales].sort(porNombre), [profesionales]);
  const abiertas = useMemo(() => NH.casa.incidenciasAbiertas(incidencias), [incidencias]);
  const resueltas = useMemo(() => incidencias.filter((i) => !NH.casa.estaAbierta(i))
    .sort((a, b) => String(b.resueltaEn || b.fecha || '').localeCompare(String(a.resueltaEn || a.fecha || ''))), [incidencias]);
  const elementoDe = (id) => elementos.find((e) => e.id === id) || null;

  const poner = (k) => (v) => { setError(null); setF((p) => ({ ...p, [k]: v })); };
  const texto = (k) => (e) => poner(k)(e.currentTarget.value);
  const errorDe = (c) => (error && error.campo === c ? error.msg : '');

  // La garantía se propone sola con el elemento y la fecha, hasta que se toque a mano.
  const recalcular = (cambios) => setF((p) => {
    const n = { ...p, ...cambios };
    if (!n.garantiaTocada) n.enGarantia = NH.casa.garantia(elementoDe(n.elementoId), n.fecha || hoy).vigente;
    return n;
  });
  const garantia = f ? NH.casa.garantia(elementoDe(f.elementoId), f.fecha || hoy) : null;
  const elementoElegido = f ? elementoDe(f.elementoId) : null;

  const guardar = () => {
    const titulo = f.titulo.trim();
    if (!titulo) { setError({ campo: 'titulo', msg: 'Cuenta en una línea qué ha pasado.' }); return; }
    const leer = (valor, campo) => {
      if (valor.trim() === '') return { ok: true, n: null };
      const n = parsearPrecio(valor);
      if (n === null) { setError({ campo, msg: 'Escribe un importe, por ejemplo 120 o 85,50.' }); return { ok: false }; }
      return { ok: true, n };
    };
    const pre = leer(f.presupuesto, 'presupuesto'); if (!pre.ok) return;
    const cos = leer(f.coste, 'coste'); if (!cos.ok) return;
    const resuelta = f.estado === 'resuelta';
    const campos = {
      elementoId: f.elementoId, titulo, fecha: f.fecha || hoy, estado: f.estado, profesionalId: f.profesionalId,
      presupuesto: pre.n, coste: cos.n, enGarantia: f.enGarantia, resueltaEn: resuelta ? (f.resueltaEn || hoy) : null, notas: f.notas.trim(),
    };
    if (f.id) cambiar('Incidencias', f.id, campos); else insertar('Incidencias', campos);
    setF(null);
  };
  const borrar = () => { eliminar('Incidencias', borrando.id); setBorrando(null); };

  const fila = (i) => {
    const el = elementoDe(i.elementoId);
    const pro = profesionales.find((p) => p.id === i.profesionalId);
    const ESTADO = { abierta: 'Abierta', 'en-curso': 'En curso', resuelta: 'Resuelta' };
    return html`<li key=${i.id}><button type="button" class="fila fila--boton" onClick=${() => { setError(null); setF(formularioDe(i, hoy)); }}>
      <span class="fila__principal"><span class="fila__titulo">${i.titulo}</span>
        <span class="casa-meta">
          ${el && html`<span>${el.nombre}</span>`}
          <span>${ESTADO[i.estado] || (NH.casa.estaAbierta(i) ? 'Abierta' : 'Resuelta')}</span>
          ${i.fecha && html`<span>${fechaCorta(i.fecha, hoy)}</span>`}
          ${pro && html`<span>${pro.nombre}</span>`}
          ${typeof i.coste === 'number' ? html`<span class="num">Coste ${euros(i.coste)}</span>`
            : typeof i.presupuesto === 'number' && html`<span class="num">Presupuesto ${euros(i.presupuesto)}</span>`}
        </span></span>
      ${i.enGarantia && html`<span class="marca">En garantía</span>`}
    </button></li>`;
  };

  const hoja = html`<${Hoja} abierta=${!!f} titulo=${f && f.id ? 'Incidencia' : 'Nueva incidencia'} onCerrar=${() => setF(null)}
    pie=${html`<${Boton} onClick=${() => setF(null)}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    ${f && html`<div class="casa-hoja">
      <${Campo} etiqueta="Qué ha pasado" name="inc-titulo" value=${f.titulo} onInput=${texto('titulo')} autocomplete="off" error=${errorDe('titulo')} />
      <div class="casa-hoja__par">
        <div class="campo">
          <label class="campo__etiqueta" for="inc-elemento">Elemento</label>
          <select id="inc-elemento" class="campo__control" onChange=${(e) => recalcular({ elementoId: e.currentTarget.value })}>
            <option value="" selected=${!f.elementoId}>Ninguno</option>
            ${elementosOrd.map((e) => html`<option value=${e.id} selected=${f.elementoId === e.id}>${e.nombre}</option>`)}
          </select></div>
        <${Campo} etiqueta="Fecha" name="inc-fecha" type="date" value=${f.fecha} onInput=${(e) => recalcular({ fecha: e.currentTarget.value })} />
      </div>
      ${elementoElegido && html`<div class=${'casa-garantia-caja' + (garantia.vigente ? ' casa-garantia-caja--vigente' : '')} role="status">
        <p class="casa-garantia-caja__titulo">¿Está en garantía? ${garantia.diasRestantes === null ? 'No consta' : garantia.vigente ? 'Sí' : 'No'}</p>
        <p class="texto-2">${NH.casa.etiquetaGarantia(garantia)}${elementoElegido.garantiaHasta ? `, hasta el ${fechaCorta(elementoElegido.garantiaHasta, hoy)}` : ''}.</p>
        ${elementoElegido.facturaUrl && html`<p class="casa-enlaces"><${EnlaceExterno} href=${elementoElegido.facturaUrl}>Abrir la factura<//></p>`}
        ${!elementoElegido.facturaUrl && html`<p class="texto-2">Este elemento no tiene enlace a la factura.</p>`}
      </div>`}
      ${elementos.length === 0 && html`<p class="texto-2">Para ver la garantía, primero apunta el aparato en la pestaña Elementos.</p>`}
      <${Interruptor} etiqueta="Cubierta por la garantía" marcado=${f.enGarantia} onCambio=${(v) => { setError(null); setF((p) => ({ ...p, enGarantia: v, garantiaTocada: true })); }} />

      <div class="campo"><span class="campo__etiqueta">Estado</span>
        <div class="chips" role="group" aria-label="Estado">
          ${NH.casa.ESTADOS_INCIDENCIA.map((s) => html`<${Chip} activo=${f.estado === s.clave} onClick=${() => poner('estado')(s.clave)}>${s.etiqueta}<//>`)}
        </div></div>
      ${f.estado === 'resuelta' && html`<${Campo} etiqueta="Resuelta el" name="inc-resuelta" type="date" value=${f.resueltaEn || hoy} onInput=${texto('resueltaEn')} />`}
      ${f.estado !== 'resuelta' && f.id && html`<${Boton} tipo="texto" icono="check" onClick=${() => setF((p) => ({ ...p, estado: 'resuelta', resueltaEn: hoy }))}>Marcar como resuelta<//>`}

      <div class="campo">
        <label class="campo__etiqueta" for="inc-profesional">Profesional</label>
        <select id="inc-profesional" class="campo__control" onChange=${(e) => poner('profesionalId')(e.currentTarget.value)}>
          <option value="" selected=${!f.profesionalId}>Ninguno</option>
          ${profesionalesOrd.map((p) => html`<option value=${p.id} selected=${f.profesionalId === p.id}>${p.nombre}${p.oficio ? `, ${p.oficio}` : ''}</option>`)}
        </select></div>
      <div class="casa-hoja__par">
        <${Campo} etiqueta="Presupuesto (€)" name="inc-presupuesto" inputmode="decimal" value=${f.presupuesto} onInput=${texto('presupuesto')} error=${errorDe('presupuesto')} autocomplete="off" />
        <${Campo} etiqueta="Coste final (€)" name="inc-coste" inputmode="decimal" value=${f.coste} onInput=${texto('coste')} error=${errorDe('coste')} autocomplete="off" />
      </div>
      <${Campo} etiqueta="Notas" name="inc-notas" multilinea=${true} value=${f.notas} onInput=${texto('notas')} />
      ${f.id && html`<${Boton} tipo="texto" icono="basura" class="casa-peligro" onClick=${() => { setBorrando(incidencias.find((i) => i.id === f.id)); setF(null); }}>Eliminar incidencia<//>`}
    </div>`}
  <//>
  <${Hoja} abierta=${!!borrando} titulo=${borrando ? `Eliminar «${borrando.titulo}»` : ''} onCerrar=${() => setBorrando(null)}
    pie=${html`<${Boton} onClick=${() => setBorrando(null)}>Cancelar<//><${Boton} class="casa-peligro" icono="basura" onClick=${borrar}>Eliminar<//>`}>
    <p>Se quita de la lista para siempre.</p>
  <//>`;

  if (incidencias.length === 0) {
    const fase = faseCarga(false, sync);
    if (fase === 'cargando') return html`<${Cargando} filas=${3} etiqueta="Cargando las incidencias" />`;
    if (fase === 'error' || fase === 'sin_sesion') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    return html`<${Vacio} titulo="Sin incidencias"
      texto="Cuando algo se estropee, apúntalo aquí: verás al momento si el aparato sigue en garantía, con su factura."
      accion=${html`<${Boton} tipo="primario" icono="plus" onClick=${() => setF(formularioDe(null, hoy))}>Apuntar una incidencia<//>`} />${hoja}`;
  }

  return html`<div class="casa-seccion">
    <div class="casa-barra"><${Boton} tipo="primario" icono="plus" onClick=${() => setF(formularioDe(null, hoy))}>Nueva incidencia<//></div>
    <section class="bloque" aria-labelledby="inc-abiertas">
      <div class="bloque__cabecera"><h2 id="inc-abiertas">Abiertas</h2><span class="texto-2 num">${abiertas.length}</span></div>
      ${abiertas.length === 0 ? html`<p class="texto-2">No hay ninguna abierta.</p>` : html`<ul class="filas">${abiertas.map(fila)}</ul>`}
    </section>
    ${resueltas.length > 0 && html`<section class="bloque" aria-labelledby="inc-resueltas">
      <div class="bloque__cabecera"><h2 id="inc-resueltas">Resueltas</h2><span class="texto-2 num">${resueltas.length}</span></div>
      <ul class="filas">${resueltas.map(fila)}</ul>
    </section>`}
    ${hoja}
  </div>`;
}
