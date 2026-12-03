// Ayudas puras de la pantalla Compra (sin DOM ni store): se prueban en Node.

const esNum = (x) => typeof x === 'number' && Number.isFinite(x);
const cmp = (a, b) => String(a).localeCompare(String(b), 'es');

export const OTROS = 'Otros';

/** Nombre de pasillo a mostrar: vacío o un id de categoría suelto («cat-otros») cae a «Otros». */
export function pasilloDe(categoria) {
  const c = String(categoria || '').trim();
  return c === '' || /^cat-[a-z0-9-]*$/i.test(c) ? OTROS : c;
}
export const URGENTE = 'Urgente';

/** 'Ana López' → 'AL'; '' o desconocido → ''. */
export function iniciales(nombre) {
  const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '';
  const letras = partes.length === 1 ? partes[0].slice(0, 2) : partes[0][0] + partes[1][0];
  return letras.toLocaleUpperCase('es');
}

/** '3,50', '3.5', ' 3,50 € ' → 3.5; vacío o no válido → null (nunca se inventa un precio). */
export function parsearPrecio(texto) {
  const t = String(texto === null || texto === undefined ? '' : texto).replace(/[€\s  ]/g, '').replace(',', '.');
  if (t === '' || !/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

/** ultimoPrecio ?? precioHabitual de un producto, o null. */
export function precioUnidad(producto) {
  if (!producto) return null;
  if (esNum(producto.ultimoPrecio)) return producto.ultimoPrecio;
  if (esNum(producto.precioHabitual)) return producto.precioHabitual;
  return null;
}

/** Coste de la línea (precio × cantidad) o null si no hay precio. */
export function costeLinea(item, producto) {
  const p = precioUnidad(producto);
  if (p === null) return null;
  return Math.round(p * (esNum(item.cantidad) ? item.cantidad : 1) * 100) / 100;
}

/** Aisles: categorías de los productos existentes y de los sugeridos, más «Otros» al final. */
export function categoriasDisponibles(productos, sugeridos) {
  const set = new Set();
  [...(productos || []), ...(sugeridos || [])].forEach((p) => {
    const c = String((p && p.categoria) || '').trim();
    if (pasilloDe(c) !== OTROS) set.add(c);
  });
  return [...[...set].sort(cmp), OTROS];
}

/**
 * Agrupa la lista por pasillo (categoría del producto) con «Urgente» primero y «Otros» al final.
 * → [{ clave, titulo, items: [{ item, producto }] }]
 */
export function agruparLista(lista, productos) {
  const porId = new Map((productos || []).map((p) => [p.id, p]));
  const grupos = new Map();
  const nombre = (e) => (e.producto && e.producto.nombre) || '';
  (lista || []).forEach((item) => {
    const producto = porId.get(item.productoId) || null;
    const titulo = item.urgente ? URGENTE : pasilloDe(producto && producto.categoria);
    if (!grupos.has(titulo)) grupos.set(titulo, []);
    grupos.get(titulo).push({ item, producto });
  });
  const orden = (t) => (t === URGENTE ? 0 : t === OTROS ? 2 : 1);
  return [...grupos.entries()]
    .sort((a, b) => orden(a[0]) - orden(b[0]) || cmp(a[0], b[0]))
    .map(([titulo, items]) => ({ clave: titulo, titulo, items: items.sort((a, b) => cmp(nombre(a), nombre(b))) }));
}

/** Decide cómo añadir un producto a la lista: sumar a la línea existente o crear una. */
export function planAnadir(lista, producto) {
  const suma = esNum(producto.cantidadHabitual) && producto.cantidadHabitual > 0 ? producto.cantidadHabitual : 1;
  const existente = (lista || []).find((l) => l.productoId === producto.id);
  if (existente) {
    const base = esNum(existente.cantidad) ? existente.cantidad : 1;
    return { op: 'sumar', id: existente.id, campos: { cantidad: Math.round((base + suma) * 1000) / 1000 } };
  }
  return { op: 'crear', campos: { productoId: producto.id, cantidad: suma, unidad: producto.unidad || 'ud', urgente: false, nota: '' } };
}

/** Ejecuta planAnadir con las funciones del store; devuelve el id de la línea. */
export function anadirALista(lista, producto, { insertar, cambiar }) {
  const plan = planAnadir(lista, producto);
  if (plan.op === 'sumar') { cambiar('Lista', plan.id, plan.campos); return plan.id; }
  return insertar('Lista', plan.campos);
}

/** Aplica las mutaciones de un plan con el store; ignora el id de la mutación (el store pone el suyo). */
export function aplicarPlan(plan, { cambiar, eliminar }) {
  ((plan && plan.mutaciones) || []).forEach((m) => {
    if (m.op === 'delete') eliminar(m.table, m.rowId);
    else cambiar(m.table, m.rowId, m.fields);
  });
}

/** Compras de una fecha sin sesión de cierre. */
export function comprasSinCerrar(compras, fecha) {
  return (compras || []).filter((c) => c.fecha === fecha && !c.sesionId);
}

/** Suma de precio × cantidad si todas tienen precio; si falta alguno (o no hay), null. */
export function totalSugerido(pendientes) {
  if (!pendientes.length || !pendientes.every((c) => esNum(c.precio))) return null;
  const t = pendientes.reduce((s, c) => s + c.precio * (esNum(c.cantidad) ? c.cantidad : 1), 0);
  return Math.round(t * 100) / 100;
}

/** Tienda más repetida entre las compras (o ''). */
export function tiendaFrecuente(compras) {
  const veces = {};
  (compras || []).forEach((c) => { const t = String(c.tienda || '').trim(); if (t) veces[t] = (veces[t] || 0) + 1; });
  const orden = Object.keys(veces).sort((a, b) => veces[b] - veces[a] || cmp(a, b));
  return orden[0] || '';
}

/** Motivo de una sugerencia, en palabras. */
export function motivoSugerencia(s) {
  const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;
  const hace = s.diasDesde === 0 ? 'hoy' : `hace ${dias(s.diasDesde)}`;
  return `Sueles comprarlo cada ~${dias(Math.round(s.medianaDias))}; la última vez, ${hace}`;
}

/** Compras por fecha, la más reciente primero. → [{ fecha, compras }] */
export function agruparHistorial(compras) {
  const por = new Map();
  (compras || []).forEach((c) => {
    if (!c.fecha) return;
    if (!por.has(c.fecha)) por.set(c.fecha, []);
    por.get(c.fecha).push(c);
  });
  return [...por.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([fecha, lista]) => ({ fecha, compras: lista.sort((a, b) => cmp(a.nombre || '', b.nombre || '')) }));
}

export const capitaliza = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Qué pintar según haya datos y cómo vaya la sincronización: 'datos' | 'cargando' | 'error' | 'vacio'. */
export function estadoCarga(sync, hayDatos) {
  if (hayDatos) return 'datos';
  if (sync && sync.ultima) return 'vacio';
  const e = sync && sync.estado;
  return e === 'sin_conexion' || e === 'error' ? 'error' : 'cargando';
}

/** Qué hace Enter en el buscador: añadir la coincidencia exacta, o lo mismo que el botón «Añadir «X»». */
export function accionEnter(resultados, hayExacto, texto) {
  if (hayExacto && resultados.length) return { tipo: 'producto', producto: resultados[0] };
  return String(texto || '').trim() ? { tipo: 'crear' } : null;
}

/** Compras sin sesión de cierre, de cualquier fecha. */
export function comprasSinSesion(compras) {
  return (compras || []).filter((c) => c.fecha && !c.sesionId);
}

/** Fecha por defecto del cierre: la más reciente con compras sin cerrar, o hoy. */
export function fechaCierre(compras, hoy) {
  const fechas = comprasSinSesion(compras).map((c) => c.fecha).sort();
  return fechas.length ? fechas[fechas.length - 1] : hoy;
}

/** Suma de los precios apuntados (precio × cantidad) y cuántas compras tienen o no precio. */
export function resumenPrecios(pendientes) {
  const con = pendientes.filter((c) => esNum(c.precio));
  const suma = con.reduce((s, c) => s + c.precio * (esNum(c.cantidad) ? c.cantidad : 1), 0);
  return { suma: Math.round(suma * 100) / 100, conPrecio: con.length, sinPrecio: pendientes.length - con.length };
}

/** Nombre de una compra: el de la foto guardada, si no el del producto actual, si no un texto neutro. */
export function nombreCompra(compra, productos) {
  const propio = String(compra.nombre || '').trim();
  if (propio) return propio;
  const p = (productos || []).find((x) => x.id === compra.productoId);
  return (p && String(p.nombre || '').trim()) || 'Producto sin nombre';
}

/** Cantidad con unidad; sin unidad, un «1» suelto no se muestra. */
export function cantidadVisible(cant, unidad, formato) {
  if (!esNum(cant)) return '';
  if (!unidad && cant === 1) return '';
  return formato(cant, unidad);
}

/** El servidor escribe «Compra en tienda» si falta tienda; sin tienda decimos solo «Compra». */
export function ajustarConcepto(plan, tienda) {
  if (String(tienda || '').trim()) return plan;
  return { ...plan, mutaciones: plan.mutaciones.map((m) => (m.table === 'Movimientos' ? { ...m, fields: { ...m.fields, concepto: 'Compra' } } : m)) };
}
