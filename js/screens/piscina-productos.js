import { html, useState, useEffect } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { Vacio } from '../ui/states.js';
import { insertar, cambiar } from '../store.js';
import { numero } from '../lib/format.js';
import { piscinaNH, leerNumero, dec, num, AvisosSeguridad } from './piscina-datos.js';

/** Alta o edición de un producto de piscina: concentración y dosis del fabricante. */
function ProductoHoja({ abierta, onCerrar, producto }) {
  const [v, setV] = useState({ nombre: '', unidad: '', concentracion: '', notasDosis: '' });
  const [errores, setErrores] = useState({});
  useEffect(() => {
    if (!abierta) return;
    setErrores({});
    setV(producto
      ? { nombre: producto.nombre || '', unidad: producto.unidad || '', concentracion: num(producto.concentracion) === null ? '' : String(producto.concentracion).replace('.', ','), notasDosis: producto.notasDosis || '' }
      : { nombre: '', unidad: '', concentracion: '', notasDosis: '' });
  }, [abierta, producto && producto.id]);
  const poner = (k) => (e) => setV((p) => ({ ...p, [k]: e.currentTarget.value }));

  const guardar = (e) => {
    e.preventDefault();
    const err = {};
    const conc = v.concentracion.trim() === '' ? null : leerNumero(v.concentracion);
    if (!producto && !v.nombre.trim()) err.nombre = 'Escribe el nombre del producto.';
    if (v.concentracion.trim() !== '' && (conc === null || conc <= 0 || conc > 100)) err.concentracion = 'Escribe un número entre 0 y 100 g por 100 mL.';
    setErrores(err);
    if (Object.keys(err).length) return;
    const campos = { unidad: v.unidad.trim(), concentracion: conc, notasDosis: v.notasDosis.trim() };
    if (producto) cambiar('Productos', producto.id, campos);
    else insertar('Productos', { ...campos, nombre: v.nombre.trim(), categoria: 'Piscina' });
    onCerrar();
  };

  return html`<${Hoja} abierta=${abierta} titulo=${producto ? producto.nombre : 'Producto de piscina'} onCerrar=${onCerrar}>
    <form class="formulario" onSubmit=${guardar} novalidate>
      ${!producto && html`<${Campo} etiqueta="Nombre" name="nombre" autocomplete="off" value=${v.nombre} onInput=${poner('nombre')} error=${errores.nombre} />`}
      <${Campo} etiqueta="Unidad" name="unidad" autocomplete="off" value=${v.unidad} onInput=${poner('unidad')} placeholder="L, kg, pastillas…" />
      <${Campo} etiqueta="Cloro disponible (g por 100 mL)" name="concentracion" inputmode="decimal" autocomplete="off"
        value=${v.concentracion} onInput=${poner('concentracion')} error=${errores.concentracion}
        ayuda="Solo para cloro líquido: está en la etiqueta del producto. Sin este dato no se calcula la dosis." />
      <${Campo} etiqueta="Dosis del fabricante" name="notasDosis" multilinea value=${v.notasDosis} onInput=${poner('notasDosis')}
        ayuda="Cópiala de la etiqueta. La app no calcula la dosis de pH: solo te la enseña." />
      <${Boton} tipo="primario" type="submit" ancho>Guardar producto<//>
    </form>
  <//>`;
}

/** Calculadora: cloro líquido con concentración registrada; para el pH, solo la dosis del fabricante. */
function Calculadora({ productos, ajustes, estado }) {
  const P = piscinaNH();
  const [modo, setModo] = useState('cloro');
  const [productoId, setProductoId] = useState('');
  const [actual, setActual] = useState('');
  const [objetivo, setObjetivo] = useState('');
  const producto = productos.find((p) => p.id === productoId) || null;

  const cloro = estado.parametros.find((p) => p.clave === 'cloroLibre');
  useEffect(() => { if (cloro && cloro.valor !== null && actual === '') setActual(String(cloro.valor).replace('.', ',')); }, [cloro && cloro.valor]);

  const a = leerNumero(actual);
  const o = leerNumero(objetivo);
  const delta = a !== null && o !== null ? Math.round((o - a) * 100) / 100 : null;
  const rango = ajustes.rangos.cloroLibre;
  const ayudaObjetivo = rango.min !== null || rango.max !== null
    ? `Rango objetivo: ${rango.min !== null ? dec(rango.min) : '…'} a ${rango.max !== null ? dec(rango.max) : '…'} mg/L` : null;

  let resultado = null;
  if (modo === 'cloro') {
    if (ajustes.cloracion !== 'liquido') {
      resultado = html`<p class="nota"><span>Tu cloración es «${ajustes.cloracion === 'salina' ? 'electrólisis salina' : 'pastillas'}»: la dosis solo se calcula con cloro líquido. Puedes cambiarlo en los ajustes.</span></p>`;
    } else if (!producto) {
      resultado = html`<p class="tenue">Elige un producto de cloro líquido.</p>`;
    } else if (num(producto.concentracion) === null || producto.concentracion <= 0) {
      resultado = html`<p class="nota nota--aviso"><span>«${producto.nombre}» no tiene la concentración registrada, así que no se calcula la dosis. Añádela en el producto (está en la etiqueta).</span></p>`;
    } else if (delta === null) {
      resultado = html`<p class="tenue">Escribe el cloro actual y el que quieres alcanzar.</p>`;
    } else if (delta <= 0) {
      resultado = html`<p class="texto-2">No hace falta añadir cloro: ya estás en o por encima del objetivo.</p>`;
    } else {
      const ml = P.dosisCloro(delta, ajustes.volumen, producto.concentracion);
      resultado = html`<div class="piscina-dosis" role="status">
        <p class="piscina-dosis__valor num">${ml >= 1000 ? `${numero(Math.round(ml / 10) / 100)} L` : `${numero(ml)} mL`}</p>
        <p class="texto-2">de ${producto.nombre} para subir ${numero(delta)} mg/L en ${numero(ajustes.volumen)} m³, con ${numero(producto.concentracion)} g de cloro por 100 mL.</p>
        <p class="tenue pequeno">Cálculo orientativo. Si te pasas de cloro, no añadas nada y espera.</p>
      </div>`;
    }
  } else if (!producto) {
    resultado = html`<p class="tenue">Elige el producto para corregir el pH.</p>`;
  } else {
    const dosis = P.dosisPh(producto);
    resultado = dosis
      ? html`<div class="piscina-dosis"><p class="tenue pequeno">Dosis del fabricante, tal como la anotaste</p><p class="piscina-dosis__texto">${dosis}</p>
          <p class="tenue pequeno">La app no calcula la dosis de pH. Añade el producto poco a poco y vuelve a medir.</p></div>`
      : html`<p class="nota nota--aviso"><span>«${producto.nombre}» no tiene la dosis del fabricante anotada. Añádela en el producto: la app no calcula la dosis de pH.</span></p>`;
  }

  return html`<section class="bloque" aria-labelledby="pis-calc">
    <h2 id="pis-calc">Calculadora de dosis</h2>
    <${AvisosSeguridad} />
    <div class="chips" role="group" aria-label="Qué corregir">
      <${Chip} activo=${modo === 'cloro'} onClick=${() => { setModo('cloro'); setProductoId(''); }}>Cloro<//>
      <${Chip} activo=${modo === 'ph'} onClick=${() => { setModo('ph'); setProductoId(''); }}>pH<//>
    </div>
    <label class="campo"><span class="campo__etiqueta">Producto</span>
      <select class="campo__control" value=${productoId} onChange=${(e) => setProductoId(e.currentTarget.value)}>
        <option value="" selected=${productoId === ''}>Elige un producto</option>
        ${productos.map((p) => html`<option value=${p.id} selected=${productoId === p.id}>${p.nombre}</option>`)}
      </select>
      <p class="campo__ayuda"></p>
    </label>
    ${modo === 'cloro' && html`<div class="formulario__par">
      <${Campo} etiqueta="Cloro actual (mg/L)" name="calc-actual" inputmode="decimal" autocomplete="off" value=${actual}
        onInput=${(e) => setActual(e.currentTarget.value)} />
      <${Campo} etiqueta="Cloro que quieres (mg/L)" name="calc-objetivo" inputmode="decimal" autocomplete="off" value=${objetivo}
        onInput=${(e) => setObjetivo(e.currentTarget.value)} ayuda=${ayudaObjetivo} />
    </div>`}
    ${resultado}
  </section>`;
}

export function Productos({ productos, ajustes, estado }) {
  const [editando, setEditando] = useState(null); // null, 'nuevo' o un producto
  return html`<div class="piscina-productos">
    <section class="bloque" aria-labelledby="pis-prod">
      <div class="bloque__cabecera">
        <h2 id="pis-prod">Productos de piscina</h2>
        <${Boton} tipo="texto" icono="plus" onClick=${() => setEditando('nuevo')}>Nuevo<//>
      </div>
      ${productos.length === 0 ? html`<${Vacio} titulo="Aún no hay productos de piscina"
          texto="Añade el cloro, el corrector de pH y lo demás, con la concentración y la dosis de la etiqueta."
          accion=${html`<${Boton} tipo="primario" icono="plus" onClick=${() => setEditando('nuevo')}>Añadir un producto<//>`} />` : html`
        <ul class="filas">
          ${productos.map((p) => html`<li>
            <button type="button" class="fila fila--boton" onClick=${() => setEditando(p)}>
              <span class="fila__principal">
                <span class="fila__titulo">${p.nombre}</span>
                <span class="fila__meta">${[num(p.concentracion) !== null ? `${numero(p.concentracion)} g de cloro por 100 mL` : null,
                  p.notasDosis ? 'dosis del fabricante anotada' : null].filter(Boolean).join(', ') || 'Sin concentración ni dosis anotadas'}</span>
              </span>
            </button>
          </li>`)}
        </ul>`}
    </section>
    <${Calculadora} productos=${productos} ajustes=${ajustes} estado=${estado} />
    <${ProductoHoja} abierta=${editando !== null} onCerrar=${() => setEditando(null)} producto=${editando && editando !== 'nuevo' ? editando : null} />
  </div>`;
}
