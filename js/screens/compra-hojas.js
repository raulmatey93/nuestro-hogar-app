import { html, useEffect, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Interruptor, Cantidad } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { euros } from '../lib/format.js';
import { parsearPrecio, comprasSinCerrar } from '../lib/compra.js';

const aTexto = (n) => (typeof n === 'number' && Number.isFinite(n) ? String(n).replace('.', ',') : '');

/** Hoja de edición de una línea de la lista (un toque en la fila). */
export function HojaEditarItem({ item, producto, onCerrar, onGuardar, onComprar, onQuitar }) {
  const [f, setF] = useState(null);
  const [error, setError] = useState('');
  const id = item ? item.id : null;

  useEffect(() => {
    if (!item) { setF(null); return; }
    setError('');
    setF({
      cantidad: typeof item.cantidad === 'number' ? item.cantidad : 1, unidad: item.unidad || '',
      urgente: !!item.urgente, nota: item.nota || '', tienda: (producto && producto.tienda) || '', precio: '',
    });
  }, [id]);

  // kg y l admiten medios (0,5 kg, 1,5 l); el resto, de uno en uno.
  const paso = f && /^(kg|kilos?|l|litros?)$/i.test(f.unidad.trim()) ? 0.5 : 1;
  const poner = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  const texto = (k) => (e) => poner(k)(e.currentTarget.value);

  const comprar = () => {
    const vacio = f.precio.trim() === '';
    const precio = vacio ? null : parsearPrecio(f.precio);
    if (!vacio && precio === null) { setError('Escribe un importe como 3,50, o déjalo vacío.'); return; }
    onComprar(f, precio);
  };

  return html`<${Hoja} abierta=${!!item && !!f} titulo=${(producto && producto.nombre) || 'Producto'} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" onClick=${() => onGuardar(f)}>Guardar<//>`}>
    ${f && html`
      <div class="compra-hoja">
        <div class="compra-hoja__fila">
          <div class="campo"><span class="campo__etiqueta" id="compra-cant-etiqueta">Cantidad</span>
            <${Cantidad} valor=${f.cantidad} min=${paso} paso=${paso} onCambio=${poner('cantidad')} /></div>
          <${Campo} etiqueta="Unidad" name="compra-unidad" value=${f.unidad} onInput=${texto('unidad')} placeholder="ud" autocomplete="off" />
        </div>
        <${Interruptor} etiqueta="Urgente" marcado=${f.urgente} onCambio=${poner('urgente')} />
        <${Campo} etiqueta="Nota" name="compra-nota" value=${f.nota} onInput=${texto('nota')} placeholder="Marca, tamaño…" autocomplete="off" />
        <${Campo} etiqueta="Tienda" name="compra-tienda" value=${f.tienda} onInput=${texto('tienda')} autocomplete="off"
          ayuda="Se guarda en el producto, no solo en esta línea" />
        <div class="pozo compra-hoja__comprar">
          <${Campo} etiqueta="Precio pagado" name="compra-precio" value=${f.precio} inputmode="decimal" autocomplete="off"
            onInput=${(e) => { setError(''); poner('precio')(e.currentTarget.value); }}
            ayuda="Por unidad, en euros. Déjalo vacío si no lo sabes" error=${error} />
          <${Boton} icono="check" onClick=${comprar}>Marcar comprado<//>
        </div>
        <${Boton} tipo="texto" icono="basura" class="compra-peligro compra-hoja__accion" onClick=${onQuitar}>Quitar de la lista<//>
      </div>`}
  <//>`;
}

/** Hoja de «Cerrar compra»: total del ticket, tienda y fecha. */
export function HojaCerrar({ abierta, compras, fechaInicial, resumen, totalInicial, tiendaInicial, onCerrar, onConfirmar }) {
  const [f, setF] = useState({ total: '', tienda: '', fecha: fechaInicial });
  const [error, setError] = useState('');

  useEffect(() => {
    if (!abierta) return;
    setError('');
    setF({ total: aTexto(totalInicial), tienda: tiendaInicial || '', fecha: fechaInicial });
  }, [abierta]);

  const texto = (k) => (e) => { setError(''); setF((p) => ({ ...p, [k]: e.currentTarget.value })); };
  const errorDe = (campo) => (error && error.campo === campo ? error.msg : '');
  const sinCerrar = comprasSinCerrar(compras, f.fecha).length;

  const confirmar = () => {
    const total = parsearPrecio(f.total);
    if (total === null || total <= 0) { setError({ campo: 'total', msg: 'Escribe el total del ticket, mayor que 0.' }); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) { setError({ campo: 'fecha', msg: 'Elige la fecha de la compra.' }); return; }
    onConfirmar({ total, tienda: f.tienda.trim(), fecha: f.fecha });
  };

  const ayudaTotal = totalInicial !== null && totalInicial !== undefined ? 'Suma de los precios apuntados; cámbialo si el ticket difiere'
    : resumen && resumen.conPrecio > 0 ? `Lo marcado con precio suma ${euros(resumen.suma)}; ${resumen.sinPrecio} sin precio`
    : 'En euros';
  const ayudaFecha = sinCerrar === 0
    ? 'No hay productos comprados ese día; solo se registrará el gasto'
    : sinCerrar === 1 ? 'Se cierra 1 producto comprado ese día' : `Se cierran ${sinCerrar} productos comprados ese día`;

  return html`<${Hoja} abierta=${abierta} titulo="Cerrar compra" onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" onClick=${confirmar}>Cerrar compra<//>`}>
    <div class="compra-hoja">
      <${Campo} etiqueta="Total del ticket" name="cierre-total" value=${f.total} inputmode="decimal" autocomplete="off"
        onInput=${texto('total')} error=${errorDe('total')} ayuda=${ayudaTotal} />
      <${Campo} etiqueta="Tienda" name="cierre-tienda" value=${f.tienda} onInput=${texto('tienda')} autocomplete="off" />
      <${Campo} etiqueta="Fecha" name="cierre-fecha" type="date" value=${f.fecha} onInput=${texto('fecha')} error=${errorDe('fecha')} ayuda=${ayudaFecha} />
    </div>
  <//>`;
}
