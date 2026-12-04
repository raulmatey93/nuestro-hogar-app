import { html, useEffect, useMemo, useRef, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Cargando, Vacio, ErrorEstado, Aviso } from '../ui/states.js';
import { useTabla, useEstadoSync, insertar, cambiar, eliminar, sincronizar, actorActual } from '../store.js';
import { hoyMadrid } from '../lib/dates.js';
import { euros, cantidad as fmtCantidad } from '../lib/format.js';
import { navegar } from '../router.js';
import {
  OTROS, pasilloDe, iniciales, categoriasDisponibles, agruparLista, anadirALista, aplicarPlan, costeLinea,
  comprasSinCerrar, comprasSinSesion, fechaCierre, totalSugerido, resumenPrecios, tiendaFrecuente, capitaliza,
  estadoCarga, accionEnter, cantidadVisible, ajustarConcepto,
} from '../lib/compra.js';
import { HojaEditarItem, HojaCerrar } from './compra-hojas.js';
import { Tipicos } from './compra-catalogo.js';

const ESPERA_DESHACER = 5000;
const MAX_RESULTADOS = 6;
const uuid = () => globalThis.crypto.randomUUID();

function Fila({ e, quien, enUrgente, onComprar, onEditar }) {
  const { item, producto } = e;
  const nombre = producto ? producto.nombre : 'Producto eliminado';
  const coste = costeLinea(item, producto);
  const cant = cantidadVisible(item.cantidad, item.unidad, fmtCantidad);
  const tienda = producto && producto.tienda;
  const pasillo = enUrgente && producto && pasilloDe(producto.categoria);
  return html`<li class="compra-fila">
    <button type="button" class="compra-fila__circulo" aria-label=${`Marcar ${nombre} como comprado`} onClick=${onComprar}>
      <${Icono} nombre="circulo" tam=${26} /></button>
    <button type="button" class="compra-fila__cuerpo" onClick=${onEditar}>
      <span class="fila__principal">
        <span class="fila__titulo">${nombre}</span>
        <span class="compra-fila__meta">
          ${cant && html`<span>${cant}</span>`}
          ${tienda && html`<span>${tienda}</span>`}
          ${pasillo && html`<span>${pasillo}</span>`}
          ${item.nota && html`<span>${item.nota}</span>`}
        </span>
      </span>
      ${quien && html`<span class="compra-fila__quien"><span class="visually-hidden">Último cambio: ${quien.nombre}</span><span aria-hidden="true">${iniciales(quien.nombre)}</span></span>`}
      ${coste !== null && html`<span class="compra-fila__coste num">${euros(coste)}</span>`}
    </button>
  </li>`;
}

/** Pestaña «Lista»: buscador que añade, lista por pasillos, marcar comprado con deshacer y cierre. */
export function Lista({ buscar }) {
  const productos = useTabla('Productos');
  const lista = useTabla('Lista');
  const compras = useTabla('Compras');
  const personas = useTabla('Personas');
  const pedidos = useTabla('Pedidos');
  const sync = useEstadoSync();
  const [enCamino, setEnCamino] = useState(null);
  const [q, setQ] = useState('');
  const [pasillo, setPasillo] = useState(OTROS);
  const [editandoId, setEditandoId] = useState(null);
  const [cerrando, setCerrando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [ocultos, setOcultos] = useState([]);
  const pend = useRef(new Map());
  const montado = useRef(true);
  const caja = useRef(null);
  const hoy = hoyMadrid();
  const NH = globalThis.NH;

  // Marcar comprado o quitar: se oculta la fila y las mutaciones se aplican a los 5 s, al salir o al ocultar la página.
  const aplicarUna = (clave) => {
    const p = pend.current.get(clave);
    if (!p) return;
    clearTimeout(p.timer);
    pend.current.delete(clave);
    aplicarPlan(p.plan, { cambiar, eliminar });
  };
  const volcar = () => {
    [...pend.current.keys()].forEach(aplicarUna);
    if (montado.current) setOcultos([]);
  };

  useEffect(() => {
    montado.current = true;
    const alOcultar = () => { if (document.hidden) volcar(); };
    document.addEventListener('visibilitychange', alOcultar);
    addEventListener('pagehide', volcar);
    return () => {
      document.removeEventListener('visibilitychange', alOcultar);
      removeEventListener('pagehide', volcar);
      montado.current = false;
      volcar();
    };
  }, []);

  useEffect(() => {
    if (buscar && caja.current) {
      const campo = caja.current.querySelector('input');
      if (campo) campo.focus();
    }
  }, [buscar]);

  const posponer = (clave, plan, texto, comprado) => {
    if (pend.current.has(clave) || !plan.mutaciones.length) return;
    const timer = setTimeout(() => {
      aplicarUna(clave);
      if (montado.current) setOcultos((o) => o.filter((x) => x.clave !== clave));
    }, ESPERA_DESHACER);
    pend.current.set(clave, { plan, timer });
    setOcultos((o) => [...o, { clave, texto, comprado }]);
  };
  const nombreDe = (producto) => (producto ? producto.nombre : 'Producto');

  const marcar = (item, producto, precio) => {
    if (pend.current.has(item.id)) return;
    const plan = NH.shopping.planComprar(item, producto, compras, { precio, fecha: hoy, uuid });
    posponer(item.id, plan, `Comprado: ${nombreDe(producto)}`, true);
  };

  // Quitar sin comprarlo (añadido por error o ya no hace falta): no deja nada en el historial.
  const quitar = (item, producto) => {
    posponer(item.id, { mutaciones: [{ table: 'Lista', op: 'delete', rowId: item.id }] }, `Quitado de la lista: ${nombreDe(producto)}`, false);
  };

  const deshacer = () => {
    const ultimo = ocultos[ocultos.length - 1];
    if (!ultimo) return;
    const p = pend.current.get(ultimo.clave);
    if (p) clearTimeout(p.timer);
    pend.current.delete(ultimo.clave);
    setOcultos((o) => o.filter((x) => x.clave !== ultimo.clave));
  };

  const enfocarBuscador = () => { const c = caja.current && caja.current.querySelector('input'); if (c) c.focus(); };

  const anadir = (producto) => {
    anadirALista(lista, producto, { insertar, cambiar });
    // «Ya está en camino»: avisa si un pedido abierto lo trae, para no comprarlo dos veces.
    const pedido = NH.pedidos && NH.pedidos.enCamino ? NH.pedidos.enCamino(pedidos, producto.nombre, hoy)[0] : null;
    setEnCamino(pedido ? { nombre: producto.nombre, tienda: pedido.tienda || 'un pedido' } : null);
    setQ('');
    enfocarBuscador();
  };

  const crear = () => {
    const nombre = capitaliza(q.trim().replace(/\s+/g, ' '));
    if (!nombre) return;
    const campos = { nombre, categoria: pasillo, unidad: 'ud', favorito: false };
    const id = insertar('Productos', campos);
    if (!id) return; // bloqueado por la guardia de datos sensibles
    anadir({ id, ...campos });
  };

  const norm = (s) => NH.util.normalizeText(s);
  const resultados = q.trim() ? NH.shopping.findProduct(productos, q).slice(0, MAX_RESULTADOS) : [];
  const hayExacto = resultados.length > 0 && norm(resultados[0].nombre) === norm(q);
  const enviar = (ev) => {
    ev.preventDefault();
    const accion = accionEnter(resultados, hayExacto, q);
    if (!accion) return;
    if (accion.tipo === 'producto') anadir(accion.producto); else crear();
  };

  const ocultosSet = new Set(ocultos.map((o) => o.clave));
  const visibles = useMemo(() => lista.filter((l) => !ocultosSet.has(l.id)), [lista, ocultos]);
  const grupos = useMemo(() => agruparLista(visibles, productos), [visibles, productos]);
  const quienDe = (por) => personas.find((p) => p.id === por) || null;
  const pasillos = useMemo(() => categoriasDisponibles(productos, NH.seeds.productosSugeridos()), [productos]);
  const est = NH.shopping.estimate(visibles, productos);
  const sinSesion = comprasSinSesion(compras);
  const fechaDelCierre = fechaCierre(compras, hoy);
  const sinCerrar = comprasSinCerrar(compras, fechaDelCierre);

  const editando = editandoId ? lista.find((l) => l.id === editandoId) || null : null;
  const productoEditando = editando ? productos.find((p) => p.id === editando.productoId) || null : null;

  const guardarEdicion = (f) => {
    const campos = {};
    ['cantidad', 'unidad', 'urgente', 'nota'].forEach((k) => {
      const nuevo = k === 'unidad' ? f.unidad.trim() : f[k];
      const actual = editando[k] === undefined || editando[k] === null ? (k === 'urgente' ? false : '') : editando[k];
      if (nuevo !== actual) campos[k] = nuevo;
    });
    if (Object.keys(campos).length) cambiar('Lista', editando.id, campos);
    if (productoEditando && f.tienda.trim() !== (productoEditando.tienda || '')) cambiar('Productos', productoEditando.id, { tienda: f.tienda.trim() });
    setEditandoId(null);
  };

  const comprarDesdeHoja = (f, precio) => {
    const tienda = f.tienda.trim();
    if (productoEditando && tienda !== (productoEditando.tienda || '')) cambiar('Productos', productoEditando.id, { tienda });
    marcar({ ...editando, cantidad: f.cantidad, unidad: f.unidad.trim() || editando.unidad },
      productoEditando && { ...productoEditando, tienda }, precio);
    setEditandoId(null);
  };

  const quitarDesdeHoja = () => {
    quitar(editando, productoEditando);
    setEditandoId(null);
  };

  const abrirCierre = () => { volcar(); setCerrando(true); };

  const cerrarCompra = ({ total, tienda, fecha }) => {
    volcar();
    const actorId = actorActual();
    const plan = NH.shopping.planCerrarCompra(compras, { fecha, tienda, total, categoriaId: 'cat-supermercado', actorId, uuid });
    aplicarPlan(ajustarConcepto(plan, tienda), { cambiar, eliminar });
    setCerrando(false);
    setMensaje(`Compra cerrada: ${euros(total)}`);
    setTimeout(() => { if (montado.current) setMensaje(''); }, 4000);
  };

  const carga = estadoCarga(sync, productos.length > 0 || lista.length > 0);
  const cargando = carga === 'cargando';
  const fallo = carga === 'error';
  const ultimo = ocultos[ocultos.length - 1];
  const compradosOcultos = ocultos.some((o) => o.comprado);

  return html`
    <section class="bloque" aria-label="Añadir a la lista">
      <div ref=${caja}>
        <form onSubmit=${enviar}>
          <${Campo} etiqueta="Añadir a la lista" name="buscar" type="search" value=${q} placeholder="Leche, pañales…"
            autocomplete="off" enterkeyhint="done" onInput=${(e) => setQ(e.currentTarget.value)} />
        </form>
      </div>
      ${q.trim() && html`<div class="compra-resultados">
        ${resultados.length > 0 && html`<ul class="filas">
          ${resultados.map((p) => html`<li><button type="button" class="fila fila--boton" onClick=${() => anadir(p)}>
            <span class="fila__principal"><span class="fila__titulo">${p.nombre}</span>
              <span class="compra-fila__meta"><span>${pasilloDe(p.categoria)}</span>${lista.some((l) => l.productoId === p.id) && html`<span>Ya está en la lista</span>`}</span></span>
            <${Icono} nombre="plus" tam=${20} /></button></li>`)}
        </ul>`}
        ${!hayExacto && html`<div class="pozo compra-nuevo">
          <p class="texto-2">Pasillo del producto nuevo</p>
          <div class="chips" role="group" aria-label="Pasillo">
            ${pasillos.map((c) => html`<${Chip} activo=${pasillo === c} onClick=${() => setPasillo(c)}>${c}<//>`)}
          </div>
          <${Boton} tipo="primario" icono="plus" onClick=${crear}>Añadir «${q.trim()}»<//>
        </div>`}
      </div>`}
      ${enCamino && html`<p class="nota" role="status"><${Icono} nombre="camion" tam=${16} />
        ${enCamino.nombre} ya está en camino en ${enCamino.tienda}. <a href="#/paquetes">Ver el pedido</a></p>`}
    </section>

    ${cargando ? html`<${Cargando} filas=${4} etiqueta="Cargando la lista" />`
      : fallo ? html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`
      : productos.length === 0 ? html`<${Tipicos} />`
      : grupos.length === 0 ? html`<${Vacio} titulo="La lista está vacía"
          texto="Busca arriba lo que falte, o recupera tus habituales en Preparar."
          accion=${html`<${Boton} onClick=${() => navegar('/compra/preparar')}>Ver habituales<//>`} />`
      : grupos.map((g) => html`<section class="bloque" aria-label=${g.titulo}>
          <div class="bloque__cabecera"><h2 class="compra-grupo">${g.titulo}</h2><span class="texto-2 num">${g.items.length}</span></div>
          <ul class="filas">${g.items.map((e) => html`<${Fila} key=${e.item.id} e=${e} quien=${quienDe(e.item.por)} enUrgente=${g.titulo === 'Urgente'}
            onComprar=${() => marcar(e.item, e.producto)} onEditar=${() => setEditandoId(e.item.id)} />`)}</ul>
        </section>`)}

    ${(visibles.length > 0 || sinSesion.length > 0 || ocultos.length > 0) && html`<section class="pozo compra-pie" aria-label="Resumen de la compra">
      <div class="compra-pie__cifras">
        ${est.conPrecio > 0 ? html`<span class="compra-pie__total num">≈ ${euros(est.total)}</span>` : html`<span class="compra-pie__total">Sin precios todavía</span>`}
        <span class="texto-2 num">${est.conPrecio} de ${est.conPrecio + est.sinPrecio} con precio</span>
        ${sinSesion.length > 0 && html`<span class="texto-2 num">${sinSesion.length === 1 ? '1 producto comprado sin cerrar' : `${sinSesion.length} productos comprados sin cerrar`}</span>`}
        ${sinSesion.length === 0 && !compradosOcultos && html`<span class="texto-2">Marca lo que compres para poder cerrar la compra</span>`}
      </div>
      <${Boton} tipo="primario" icono="carrito" disabled=${sinSesion.length === 0 && !compradosOcultos} onClick=${abrirCierre}>Cerrar compra<//>
    </section>`}

    <${HojaEditarItem} item=${editando} producto=${productoEditando} onCerrar=${() => setEditandoId(null)}
      onGuardar=${guardarEdicion} onComprar=${comprarDesdeHoja} onQuitar=${quitarDesdeHoja} />
    <${HojaCerrar} abierta=${cerrando} compras=${compras} fechaInicial=${fechaDelCierre} resumen=${resumenPrecios(sinCerrar)} totalInicial=${totalSugerido(sinCerrar)}
      tiendaInicial=${tiendaFrecuente(sinCerrar)} onCerrar=${() => setCerrando(false)} onConfirmar=${cerrarCompra} />
    ${ultimo ? html`<${Aviso} texto=${ultimo.texto} accion="Deshacer" onAccion=${deshacer} />`
      : mensaje ? html`<${Aviso} texto=${mensaje} />` : null}
    ${(ultimo || mensaje) && html`<div class="compra-espacio-aviso" aria-hidden="true"></div>`}`;
}
