import { html, useEffect, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Interruptor } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { insertar, cambiar, eliminar, useTabla } from '../store.js';
import { parsearPrecio } from '../lib/compra.js';
import { Seleccion, esEnlace, fechaValida, mensajeSensible } from './bebe-comun.js';

export const ESTADOS = [
  { valor: 'pedido', texto: 'Pedido hecho' },
  { valor: 'enviado', texto: 'Enviado' },
  { valor: 'en camino', texto: 'En camino' },
  { valor: 'entregado', texto: 'Entregado' },
  { valor: 'devuelto', texto: 'Devuelto' },
  { valor: 'cancelado', texto: 'Cancelado' },
];

/** Enlace para abrir el pedido: el de la tienda o, en pedidos antiguos, el que se guardó como seguimiento. */
export const enlaceDe = (p) => (p && esEnlace(p.enlace) ? p.enlace : p && esEnlace(p.seguimiento) ? p.seguimiento : '');

export const etiquetaEstado = (e) => (ESTADOS.find((x) => x.valor === String(e || '').toLowerCase()) || { texto: e || 'Sin estado' }).texto;

/** Artículos → una línea por artículo («2 x Pañales» si la cantidad no es 1). */
export function articulosATexto(pedido) {
  return globalThis.NH.pedidos.articulos(pedido).map((a) => (a.cantidad !== 1 ? `${a.cantidad} x ${a.nombre}` : a.nombre)).join('\n');
}

/** Texto (una línea por artículo, «2 x nombre» opcional) → [{ nombre, cantidad }]. Conserva la imagen de los que ya existían. */
export function textoAArticulos(texto, previos = []) {
  const imagenes = new Map(previos.map((a) => [a.nombre.toLowerCase(), a.imagen]));
  return String(texto).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = /^(\d+(?:[.,]\d+)?)\s*[x×]\s*(.+)$/i.exec(l);
    const nombre = m ? m[2].trim() : l;
    const a = { nombre, cantidad: m ? Number(m[1].replace(',', '.')) || 1 : 1 };
    const img = imagenes.get(nombre.toLowerCase());
    if (img) a.imagen = img;
    return a;
  });
}

const VACIO = {
  id: null, tienda: '', numero: '', articulos: '', importe: '', fechaPedido: '', llegadaEstimada: '', transportista: '', enlace: '',
  estado: 'pedido', quien: '', regalo: false, paraQuien: '', devolucionHasta: '', garantiaHasta: '', notas: '',
};

function desdePedido(p, hoyIso) {
  if (!p) return { ...VACIO, fechaPedido: hoyIso };
  return {
    id: p.id, tienda: p.tienda || '', numero: p.numero || '', articulos: articulosATexto(p),
    importe: typeof p.importe === 'number' ? String(p.importe).replace('.', ',') : '', fechaPedido: p.fechaPedido || '',
    llegadaEstimada: p.llegadaEstimada || '', transportista: p.transportista || '', enlace: enlaceDe(p),
    estado: String(p.estado || 'pedido').toLowerCase(), quien: p.quien || '', regalo: !!p.regalo, paraQuien: p.paraQuien || '',
    devolucionHasta: p.devolucionHasta || '', garantiaHasta: p.garantiaHasta || '', notas: p.notas || '',
  };
}

/** Hoja de alta y edición de un pedido. `pedido`: fila a editar, `{}` para uno nuevo, null cerrada. */
export function PedidoHoja({ pedido, hoyIso, onCerrar }) {
  const personas = useTabla('Personas');
  const [f, setF] = useState(VACIO);
  const [error, setError] = useState('');
  useEffect(() => { if (pedido) { setError(''); setF(desdePedido(pedido.id ? pedido : null, hoyIso)); } }, [pedido]);

  const poner = (k) => (e) => { setError(''); const v = e.currentTarget.value; setF((p) => ({ ...p, [k]: v })); };
  const adultos = personas.filter((p) => p.rol !== 'bebé');

  const guardar = () => {
    const tienda = f.tienda.trim();
    if (!tienda) { setError('Escribe la tienda.'); return; }
    let importe = null;
    if (f.importe.trim() !== '') {
      importe = parsearPrecio(f.importe);
      if (importe === null) { setError('Escribe el importe como un número, por ejemplo 24,90.'); return; }
    }
    const enlace = f.enlace.trim();
    if (enlace && !esEnlace(enlace)) { setError('El enlace debe ser completo y empezar por https://.'); return; }
    const previos = pedido && pedido.id ? globalThis.NH.pedidos.articulos(pedido) : [];
    const campos = {
      tienda, numero: f.numero.trim(), articulos: textoAArticulos(f.articulos, previos), importe,
      fechaPedido: fechaValida(f.fechaPedido) || null, llegadaEstimada: fechaValida(f.llegadaEstimada) || null,
      transportista: f.transportista.trim(), enlace, estado: f.estado, quien: f.quien || '', regalo: f.regalo,
      paraQuien: f.regalo ? f.paraQuien.trim() : '', devolucionHasta: fechaValida(f.devolucionHasta) || null,
      garantiaHasta: fechaValida(f.garantiaHasta) || null, notas: f.notas.trim(),
    };
    // Antes el enlace se guardaba en «seguimiento»: si lo que hay ahí es un enlace, pasa a «enlace». Un código se conserva.
    if (pedido.id && esEnlace(pedido.seguimiento)) campos.seguimiento = '';
    const sensible = mensajeSensible(campos);
    if (sensible) { setError(sensible); return; }
    if (pedido.id) cambiar('Pedidos', pedido.id, campos); else insertar('Pedidos', { ...campos, origen: 'manual' });
    onCerrar();
  };

  return html`<${Hoja} abierta=${!!pedido} titulo=${pedido && pedido.id ? 'Pedido' : 'Nuevo pedido'} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    ${pedido && html`<div class="formulario">
      <div class="formulario__par">
        <${Campo} etiqueta="Tienda" name="ped-tienda" value=${f.tienda} onInput=${poner('tienda')} autocomplete="off" />
        <${Campo} etiqueta="Número de pedido" name="ped-numero" value=${f.numero} onInput=${poner('numero')} autocomplete="off" />
      </div>
      <${Campo} etiqueta="Artículos" name="ped-articulos" multilinea value=${f.articulos} onInput=${poner('articulos')}
        ayuda="Uno por línea. Si son varios, «2 x pañales talla 2». Con estos nombres la compra avisa de que ya viene." />
      <${Seleccion} etiqueta="Estado" name="ped-estado" valor=${f.estado} opciones=${ESTADOS} onCambio=${(v) => setF((p) => ({ ...p, estado: v }))} />
      <div class="formulario__par">
        <${Campo} etiqueta="Fecha del pedido" name="ped-fecha" type="date" value=${f.fechaPedido} onInput=${poner('fechaPedido')} />
        <${Campo} etiqueta="Llega el" name="ped-llega" type="date" value=${f.llegadaEstimada} onInput=${poner('llegadaEstimada')} />
      </div>
      <div class="formulario__par">
        <${Campo} etiqueta="Transportista" name="ped-transp" value=${f.transportista} onInput=${poner('transportista')} autocomplete="off" />
        <${Campo} etiqueta="Importe (€)" name="ped-importe" inputmode="decimal" value=${f.importe} onInput=${poner('importe')} autocomplete="off" />
      </div>
      <${Campo} etiqueta="Enlace del pedido o del seguimiento" name="ped-seg" type="url" value=${f.enlace} onInput=${poner('enlace')} placeholder="https://" autocomplete="off" />
      <div class="formulario__par">
        <${Campo} etiqueta="Devolución hasta" name="ped-dev" type="date" value=${f.devolucionHasta} onInput=${poner('devolucionHasta')} />
        <${Campo} etiqueta="Garantía hasta" name="ped-gar" type="date" value=${f.garantiaHasta} onInput=${poner('garantiaHasta')} />
      </div>
      ${adultos.length > 0 && html`<${Seleccion} etiqueta="Quién lo ha pedido" name="ped-quien" valor=${f.quien}
        opciones=${[{ valor: '', texto: 'Sin indicar' }, ...adultos.map((p) => ({ valor: p.id, texto: p.nombre }))]}
        onCambio=${(v) => setF((p) => ({ ...p, quien: v }))} />`}
      <${Interruptor} etiqueta="Es un regalo" marcado=${f.regalo} onCambio=${(v) => setF((p) => ({ ...p, regalo: v }))} />
      ${f.regalo && html`<${Campo} etiqueta="Para quién" name="ped-para" value=${f.paraQuien} onInput=${poner('paraQuien')} autocomplete="off" />`}
      <${Campo} etiqueta="Notas" name="ped-notas" multilinea value=${f.notas} onInput=${poner('notas')} />
      ${error && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />${error}</p>`}
      ${pedido.id && html`<${Boton} tipo="texto" icono="basura" class="bebe-peligro" onClick=${() => { eliminar('Pedidos', pedido.id); onCerrar(); }}>Eliminar pedido<//>`}
    </div>`}
  <//>`;
}
