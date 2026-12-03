import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Interruptor, Chip } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar, cambiar, eliminar } from '../store.js';
import { numero, euros } from '../lib/format.js';
import { pasilloDe, categoriasDisponibles, parsearPrecio, estadoCarga, precioUnidad } from '../lib/compra.js';

const porNombre = (a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');

/** Primer uso: productos típicos marcables que se escriben con ids deterministas (no se duplican). */
export function Tipicos() {
  const sugeridos = useMemo(() => globalThis.NH.seeds.productosSugeridos(), []);
  const [marcados, setMarcados] = useState(() => new Set(sugeridos.map((p) => p.id)));
  const alternar = (id) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const anadir = () => sugeridos.filter((p) => marcados.has(p.id)).forEach(({ id, ...campos }) => cambiar('Productos', id, { ...campos, favorito: false }));
  return html`<section class="bloque compra-tipicos" aria-labelledby="tipicos-titulo">
    <h2 id="tipicos-titulo">Empieza con productos típicos</h2>
    <p class="texto-2">Desmarca lo que no compres; podrás añadir y quitar productos cuando quieras.</p>
    <ul class="filas">
      ${sugeridos.map((p) => html`<li><label class="compra-marcable">
        <input type="checkbox" checked=${marcados.has(p.id)} onChange=${() => alternar(p.id)} />
        <span class="fila__principal"><span class="fila__titulo">${p.nombre}</span><span class="fila__meta">${pasilloDe(p.categoria)}</span></span>
      </label></li>`)}
    </ul>
    <${Boton} tipo="primario" icono="plus" disabled=${marcados.size === 0} onClick=${anadir}>Añadir al catálogo<//>
  </section>`;
}

/** Pestaña «Catálogo»: editar, favorito en un toque y borrar con confirmación. */
export function Catalogo() {
  const productos = useTabla('Productos');
  const lista = useTabla('Lista');
  const sync = useEstadoSync();
  const [q, setQ] = useState('');
  const [ed, setEd] = useState(null);
  const [error, setError] = useState('');
  const [borrando, setBorrando] = useState(null);
  const NH = globalThis.NH;

  const pasillos = useMemo(() => categoriasDisponibles(productos, NH.seeds.productosSugeridos()), [productos]);
  const filtrados = useMemo(() => {
    const n = NH.util.normalizeText(q);
    return productos.filter((p) => !n || NH.util.normalizeText(p.nombre).includes(n)).sort(porNombre);
  }, [productos, q]);

  const abrir = (p) => {
    setError('');
    setEd({
      id: p.id, nombre: p.nombre || '', categoria: pasilloDe(p.categoria), unidad: p.unidad || '',
      cantidadHabitual: typeof p.cantidadHabitual === 'number' ? String(p.cantidadHabitual).replace('.', ',') : '',
      tienda: p.tienda || '', favorito: !!p.favorito,
    });
  };
  const errorDe = (campo) => (error && error.campo === campo ? error.msg : '');
  const poner = (k) => (v) => { setError(''); setEd((p) => ({ ...p, [k]: v })); };
  const texto = (k) => (e) => poner(k)(e.currentTarget.value);

  const guardar = () => {
    const nombre = ed.nombre.trim();
    if (!nombre) { setError({ campo: 'nombre', msg: 'El producto necesita un nombre.' }); return; }
    const hab = ed.cantidadHabitual.trim() === '' ? null : parsearPrecio(ed.cantidadHabitual);
    if (ed.cantidadHabitual.trim() !== '' && (hab === null || hab <= 0)) { setError({ campo: 'habitual', msg: 'Escribe una cantidad habitual mayor que 0, o déjala vacía.' }); return; }
    cambiar('Productos', ed.id, {
      nombre, categoria: ed.categoria, unidad: ed.unidad.trim(), cantidadHabitual: hab, tienda: ed.tienda.trim(), favorito: ed.favorito,
    });
    setEd(null);
  };

  const borrar = () => {
    lista.filter((l) => l.productoId === borrando.id).forEach((l) => eliminar('Lista', l.id));
    eliminar('Productos', borrando.id);
    setBorrando(null);
  };

  if (productos.length === 0) {
    const carga = estadoCarga(sync, false);
    if (carga === 'cargando') return html`<${Cargando} filas=${4} etiqueta="Cargando el catálogo" />`;
    if (carga === 'error') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    return html`<${Tipicos} />`;
  }

  return html`
    <section class="bloque">
      <${Campo} etiqueta="Buscar en el catálogo" name="catalogo-buscar" type="search" value=${q} autocomplete="off"
        onInput=${(e) => setQ(e.currentTarget.value)} ayuda=${`${productos.length} ${productos.length === 1 ? 'producto' : 'productos'}`} />
      ${filtrados.length === 0 ? html`<${Vacio} titulo="Nada con ese nombre" texto="Prueba con otra palabra, o añade el producto desde la lista." />` : html`
      <ul class="filas">
        ${filtrados.map((p) => html`<li class="compra-fila">
          <button type="button" class="compra-fila__circulo" aria-pressed=${p.favorito ? 'true' : 'false'}
            aria-label=${`Favorito: ${p.nombre}`} onClick=${() => cambiar('Productos', p.id, { favorito: !p.favorito })}>
            <${Icono} nombre="estrella" tam=${24} /></button>
          <button type="button" class="compra-fila__cuerpo" onClick=${() => abrir(p)}>
            <span class="fila__principal"><span class="fila__titulo">${p.nombre}</span>
              <span class="compra-fila__meta"><span>${pasilloDe(p.categoria)}</span>${p.tienda && html`<span>${p.tienda}</span>`}${typeof p.cantidadHabitual === 'number' && html`<span>Habitual: ${p.unidad ? `${numero(p.cantidadHabitual)} ${p.unidad}` : numero(p.cantidadHabitual)}</span>`}</span></span>
            ${precioUnidad(p) !== null && html`<span class="compra-fila__coste num">${euros(precioUnidad(p))}${p.unidad === 'kg' ? ' el kilo' : ''}</span>`}
          </button></li>`)}
      </ul>`}
    </section>

    <${Hoja} abierta=${!!ed} titulo=${ed ? ed.nombre || 'Producto' : ''} onCerrar=${() => setEd(null)}
      pie=${html`<${Boton} onClick=${() => setEd(null)}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
      ${ed && html`<div class="compra-hoja">
        <${Campo} etiqueta="Nombre" name="cat-nombre" value=${ed.nombre} onInput=${texto('nombre')} autocomplete="off" error=${errorDe('nombre')} />
        <div class="campo"><span class="campo__etiqueta">Pasillo</span>
          <div class="chips" role="group" aria-label="Pasillo">
            ${pasillos.map((c) => html`<${Chip} activo=${ed.categoria === c} onClick=${() => poner('categoria')(c)}>${c}<//>`)}
          </div></div>
        <div class="compra-hoja__fila">
          <${Campo} etiqueta="Unidad" name="cat-unidad" value=${ed.unidad} onInput=${texto('unidad')} placeholder="ud" autocomplete="off" />
          <${Campo} etiqueta="Cantidad habitual" name="cat-habitual" value=${ed.cantidadHabitual} inputmode="decimal" onInput=${texto('cantidadHabitual')} autocomplete="off" error=${errorDe('habitual')} />
        </div>
        <${Campo} etiqueta="Tienda" name="cat-tienda" value=${ed.tienda} onInput=${texto('tienda')} autocomplete="off" />
        <${Interruptor} etiqueta="Favorito" marcado=${ed.favorito} onCambio=${poner('favorito')} />
        <${Boton} tipo="texto" icono="basura" class="compra-peligro"
          onClick=${() => { setBorrando(productos.find((p) => p.id === ed.id)); setEd(null); }}>Eliminar producto<//>
      </div>`}
    <//>

    <${Hoja} abierta=${!!borrando} titulo=${borrando ? `Eliminar ${borrando.nombre}` : ''} onCerrar=${() => setBorrando(null)}
      pie=${html`<${Boton} onClick=${() => setBorrando(null)}>Cancelar<//><${Boton} class="compra-peligro" icono="basura" onClick=${borrar}>Eliminar<//>`}>
      <p>Se quita del catálogo y de la lista de la compra. Las compras ya hechas se conservan en el historial.</p>
    <//>`;
}
