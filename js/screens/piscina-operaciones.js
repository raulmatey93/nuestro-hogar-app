import { html, useState, useEffect, useMemo } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { Vacio } from '../ui/states.js';
import { insertar, eliminar } from '../store.js';
import { relativo } from '../lib/dates.js';
import { euros, cantidad } from '../lib/format.js';
import { leerNumero, dec, AvisosSeguridad } from './piscina-datos.js';

export const TIPOS = [
  { id: 'producto', etiqueta: 'Añadir producto' },
  { id: 'lavado', etiqueta: 'Lavado del filtro' },
  { id: 'contralavado', etiqueta: 'Contralavado' },
  { id: 'limpieza', etiqueta: 'Limpieza' },
  { id: 'otra', etiqueta: 'Otra' },
];
const etiquetaTipo = (id) => (TIPOS.find((t) => t.id === id) || { etiqueta: id || 'Operación' }).etiqueta;
const VACIO = { productoId: '', cantidad: '', unidad: '', coste: '', notas: '', referencia: '' };

/** Alta de una operación. Un lavado o contralavado puede fijar la nueva presión de referencia. */
export function OperacionHoja({ abierta, onCerrar, productos, referenciaActual }) {
  const [tipo, setTipo] = useState('producto');
  const [v, setV] = useState(VACIO);
  const [errores, setErrores] = useState({});
  useEffect(() => { if (abierta) { setTipo('producto'); setV(VACIO); setErrores({}); } }, [abierta]);

  const poner = (k) => (e) => setV((p) => ({ ...p, [k]: e.currentTarget.value }));
  const elegirProducto = (e) => {
    const id = e.currentTarget.value;
    const p = productos.find((x) => x.id === id);
    setV((s) => ({ ...s, productoId: id, unidad: p && p.unidad ? p.unidad : s.unidad }));
  };

  const guardar = (e) => {
    e.preventDefault();
    const err = {};
    const campos = { fecha: new Date().toISOString(), tipo };
    const cant = v.cantidad.trim() === '' ? null : leerNumero(v.cantidad);
    const coste = v.coste.trim() === '' ? null : leerNumero(v.coste);
    const ref = v.referencia.trim() === '' ? null : leerNumero(v.referencia);
    if (v.cantidad.trim() !== '' && (cant === null || cant <= 0)) err.cantidad = 'Escribe una cantidad mayor que cero.';
    if (v.coste.trim() !== '' && (coste === null || coste < 0)) err.coste = 'Escribe el coste en euros.';
    if (v.referencia.trim() !== '' && (ref === null || ref <= 0 || ref > 4)) err.referencia = 'Escribe la presión en bar, entre 0 y 4.';
    if (tipo === 'producto' && !v.productoId) err.productoId = 'Elige el producto.';
    setErrores(err);
    if (Object.keys(err).length) return;
    if (tipo === 'producto') campos.productoId = v.productoId;
    if (cant !== null) campos.cantidad = cant;
    if (v.unidad.trim()) campos.unidad = v.unidad.trim();
    if (coste !== null) campos.coste = coste;
    if (v.notas.trim()) campos.notas = v.notas.trim();
    if ((tipo === 'lavado' || tipo === 'contralavado') && ref !== null) campos.nuevaReferencia = ref;
    insertar('PiscinaOperaciones', campos);
    onCerrar();
  };

  const lavado = tipo === 'lavado' || tipo === 'contralavado';
  return html`<${Hoja} abierta=${abierta} titulo="Operación en la piscina" onCerrar=${onCerrar}>
    <form class="formulario" onSubmit=${guardar} novalidate>
      <div class="chips" role="group" aria-label="Tipo de operación">
        ${TIPOS.map((t) => html`<${Chip} activo=${tipo === t.id} onClick=${() => setTipo(t.id)}>${t.etiqueta}<//>`)}
      </div>
      ${tipo === 'producto' && html`
        <${AvisosSeguridad} />
        <label class="campo"><span class="campo__etiqueta">Producto</span>
          <select class="campo__control" value=${v.productoId} onChange=${elegirProducto} aria-invalid=${errores.productoId ? 'true' : null}>
            <option value="" selected=${v.productoId === ''}>Elige un producto</option>
            ${productos.map((p) => html`<option value=${p.id} selected=${v.productoId === p.id}>${p.nombre}</option>`)}
          </select>
          <p class=${'campo__ayuda' + (errores.productoId ? ' campo__ayuda--error' : '')}>${errores.productoId || (productos.length ? '' : 'Aún no hay productos de piscina: añádelos en la pestaña Productos.')}</p>
        </label>`}
      <div class="formulario__par">
        <${Campo} etiqueta="Cantidad" name="cantidad" inputmode="decimal" autocomplete="off" value=${v.cantidad}
          onInput=${poner('cantidad')} error=${errores.cantidad} />
        <${Campo} etiqueta="Unidad" name="unidad" autocomplete="off" value=${v.unidad} onInput=${poner('unidad')} placeholder="L, kg, pastillas…" />
      </div>
      <${Campo} etiqueta="Coste (€)" name="coste" inputmode="decimal" autocomplete="off" value=${v.coste}
        onInput=${poner('coste')} error=${errores.coste} />
      ${lavado && html`<${Campo} etiqueta="Nueva presión de referencia (bar)" name="referencia" inputmode="decimal" autocomplete="off"
        value=${v.referencia} onInput=${poner('referencia')} error=${errores.referencia}
        ayuda=${`Lee la presión con el filtro recién lavado. Si la dejas vacía, la referencia sigue en ${dec(referenciaActual)} bar.`} />`}
      <${Campo} etiqueta="Notas" name="notas" multilinea value=${v.notas} onInput=${poner('notas')} />
      <${Boton} tipo="primario" type="submit" ancho>Guardar operación<//>
    </form>
  <//>`;
}

export function ListaOperaciones({ operaciones, productos, ahora, onNueva }) {
  const [borrando, setBorrando] = useState(null);
  const lista = useMemo(() => [...operaciones].filter((o) => o.fecha).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), [operaciones]);
  const total = useMemo(() => lista.reduce((s, o) => s + (typeof o.coste === 'number' ? o.coste : 0), 0), [lista]);
  const conCoste = lista.filter((o) => typeof o.coste === 'number').length;
  if (lista.length === 0) {
    return html`<${Vacio} titulo="Aún no hay operaciones"
      texto="Anota los productos que añades, los lavados del filtro y las limpiezas. Un lavado puede fijar la nueva presión de referencia."
      accion=${html`<${Boton} tipo="primario" icono="plus" onClick=${onNueva}>Anotar una operación<//>`} />`;
  }
  return html`
    ${conCoste > 0 && html`<div class="cifras"><div class="cifra"><p class="cifra__valor num">${euros(total)}</p>
      <p class="cifra__etiqueta">Coste anotado en ${conCoste === 1 ? 'una operación' : `${conCoste} operaciones`}</p></div></div>`}
    <ul class="filas">
      ${lista.slice(0, 40).map((o) => {
        const p = o.productoId ? productos.find((x) => x.id === o.productoId) : null;
        const detalle = [p && p.nombre, o.cantidad != null ? cantidad(o.cantidad, o.unidad) : null, typeof o.coste === 'number' ? euros(o.coste) : null]
          .filter(Boolean).join(', ');
        return html`<li>
          <div class="fila">
            <span class="fila__principal">
              <span class="fila__titulo">${etiquetaTipo(o.tipo)}${o.nuevaReferencia != null ? `, nueva referencia ${dec(o.nuevaReferencia)} bar` : ''}</span>
              <span class="fila__meta">${[detalle, relativo(o.fecha, ahora), o.notas].filter(Boolean).join('. ')}</span>
            </span>
            ${borrando === o.id ? html`
              <${Boton} tipo="texto" onClick=${() => setBorrando(null)}>Cancelar<//>
              <${Boton} onClick=${() => { eliminar('PiscinaOperaciones', o.id); setBorrando(null); }}>Borrar<//>` : html`
              <${Boton} tipo="texto" icono="basura" etiqueta=${`Borrar la operación de ${relativo(o.fecha, ahora)}`} onClick=${() => setBorrando(o.id)} />`}
          </div>
        </li>`;
      })}
    </ul>`;
}
