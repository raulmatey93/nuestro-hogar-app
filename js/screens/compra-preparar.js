import { html, useMemo } from '../vendor/standalone.module.js';
import { Boton } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { useTabla, useEstadoSync, sincronizar, insertar, cambiar, eliminar } from '../store.js';
import { hoyMadrid } from '../lib/dates.js';
import { anadirALista, motivoSugerencia, estadoCarga, pasilloDe } from '../lib/compra.js';
import { navegar } from '../router.js';

/** Pestaña «Preparar»: sugerencias por costumbre y habituales con un toque para añadir o quitar. */
export function Preparar() {
  const productos = useTabla('Productos');
  const compras = useTabla('Compras');
  const lista = useTabla('Lista');
  const sync = useEstadoSync();
  const NH = globalThis.NH;
  const hoy = hoyMadrid();

  const sugerencias = useMemo(() => NH.shopping.suggestions(productos, compras, lista, hoy), [productos, compras, lista, hoy]);
  const habituales = useMemo(() => NH.shopping.habituales(productos, compras, 40, hoy), [productos, compras, hoy]);
  const porId = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos]);

  const anadir = (producto) => anadirALista(lista, producto, { insertar, cambiar });
  const alternar = (producto) => {
    const linea = lista.find((l) => l.productoId === producto.id);
    if (linea) eliminar('Lista', linea.id); else anadir(producto);
  };

  const carga = estadoCarga(sync, productos.length > 0);
  if (carga === 'cargando') return html`<${Cargando} filas=${4} etiqueta="Cargando" />`;
  if (carga === 'error') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;

  return html`
    <section class="bloque" aria-labelledby="prep-sugerencias">
      <div class="bloque__cabecera"><h2 id="prep-sugerencias">Quizá te falta</h2></div>
      ${sugerencias.length === 0 ? html`<${Vacio} titulo="Sin sugerencias por ahora"
        texto="Salen de lo que compráis a menudo y habéis comprado en los dos últimos meses, cuando toca repetirlo." />` : html`
      <ul class="filas">
        ${sugerencias.map((s) => html`<li class="compra-fila">
          <div class="compra-fila__cuerpo compra-fila__cuerpo--texto">
            <span class="fila__principal"><span class="fila__titulo">${s.nombre}</span><span class="fila__meta">${motivoSugerencia(s)}</span></span>
          </div>
          <${Boton} icono="plus" aria-label=${`Añadir ${s.nombre} a la lista`}
            onClick=${() => porId.get(s.productoId) && anadir(porId.get(s.productoId))}>Añadir<//>
        </li>`)}
      </ul>`}
    </section>

    <section class="bloque" aria-labelledby="prep-habituales">
      <div class="bloque__cabecera"><h2 id="prep-habituales">Habituales</h2></div>
      ${habituales.length === 0 ? html`<${Vacio} titulo="Aún no hay habituales"
        texto="Salen de lo que ya has comprado y de los productos favoritos del catálogo."
        accion=${html`<${Boton} onClick=${() => navegar('/compra/catalogo')}>Abrir el catálogo<//>`} />` : html`
      <ul class="filas">
        ${habituales.map(({ producto }) => {
          const dentro = lista.some((l) => l.productoId === producto.id);
          return html`<li><button type="button" class="fila fila--boton compra-habitual" aria-pressed=${dentro ? 'true' : 'false'}
            onClick=${() => alternar(producto)}>
            <span class="fila__principal"><span class="fila__titulo">${producto.nombre}</span>
              <span class="compra-fila__meta"><span>${pasilloDe(producto.categoria)}</span>${dentro && html`<span>En la lista</span>`}</span></span>
            <${Icono} nombre=${dentro ? 'circulo-check' : 'plus'} tam=${24} />
          </button></li>`;
        })}
      </ul>`}
    </section>`;
}
