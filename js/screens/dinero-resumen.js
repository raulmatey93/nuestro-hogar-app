import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { Icono } from '../ui/icons.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { GraficoBarras } from '../ui/grafico-barras.js';
import { cambiar, sincronizar } from '../store.js';
import { hoyMadrid, fechaCorta } from '../lib/dates.js';
import { euros } from '../lib/format.js';
import { mesLargo, mesCorto, mesConAnio, capitaliza, eurosEnteros, leerImporte, aTexto, listaJson } from './dinero-comun.js';

/** Barra de presupuesto: relleno por escala (sin animar el ancho). Pasarse del límite se ve en el color y en el texto. */
export function BarraPresupuesto({ gastado, presupuesto, etiqueta }) {
  const p = presupuesto > 0 ? Math.min(1, gastado / presupuesto) : 0;
  return html`<div class="dinero-barra" role="meter" aria-label=${etiqueta} aria-valuemin="0" aria-valuemax=${presupuesto}
    aria-valuenow=${Math.min(gastado, presupuesto)} aria-valuetext=${`${euros(gastado)} de ${euros(presupuesto)}`}>
    <span class=${'dinero-barra__relleno' + (gastado > presupuesto ? ' dinero-barra__relleno--pasado' : '')} style=${`--p:${p}`}></span>
  </div>`;
}

/** Primer uso: las categorías habituales, con ids fijos para que activarlas dos veces no duplique. */
function ActivarCategorias() {
  const activar = () => globalThis.NH.seeds.categorias().forEach(({ id, ...campos }) => cambiar('Categorias', id, campos));
  return html`<${Vacio} titulo="Aún no hay categorías"
    texto="Con categorías podrás ver en qué se va el dinero y ponerle un presupuesto a cada una. Puedes empezar con las habituales y cambiarlas después."
    accion=${html`<${Boton} tipo="primario" icono="plus" onClick=${activar}>Usar categorías habituales<//>`} />`;
}

function HojaCategoria({ categoria, onCerrar }) {
  const [presupuesto, setPresupuesto] = useState('');
  const [palabras, setPalabras] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!categoria) return;
    setPresupuesto(aTexto(categoria.presupuestoMensual));
    setPalabras(listaJson(categoria.palabrasClave).join(', '));
    setError('');
  }, [categoria && categoria.id]);
  const guardar = () => {
    const vacio = presupuesto.trim() === '';
    const n = vacio ? null : leerImporte(presupuesto);
    if (!vacio && n === null) { setError('Escribe un importe, por ejemplo 400, o déjalo vacío para quitar el límite.'); return; }
    const claves = palabras.split(',').map((x) => x.trim()).filter(Boolean);
    cambiar('Categorias', categoria.id, { presupuestoMensual: n, palabrasClave: claves });
    onCerrar();
  };
  return html`<${Hoja} abierta=${!!categoria} titulo=${categoria ? categoria.nombre : ''} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    ${categoria && html`<div class="dinero-hoja">
      <${Campo} etiqueta="Presupuesto al mes (€)" name="cat-presupuesto" value=${presupuesto} inputmode="decimal" autocomplete="off"
        onInput=${(e) => { setError(''); setPresupuesto(e.currentTarget.value); }} error=${error}
        ayuda="Vacío significa sin límite." />
      <${Campo} etiqueta="Palabras clave" name="cat-palabras" value=${palabras} autocomplete="off"
        onInput=${(e) => setPalabras(e.currentTarget.value)}
        ayuda="Separadas por comas. Si el concepto de un gasto o del banco las contiene, se pone esta categoría." />
    </div>`}
  <//>`;
}

function Cargos30({ cargos, hoyIso }) {
  return html`<section class="bloque" aria-labelledby="din-prox">
    <div class="bloque__cabecera"><h2 id="din-prox">Próximos 30 días</h2></div>
    ${cargos.length === 0
      ? html`<p class="texto-2">No hay cargos previstos. Añade tus servicios y facturas y aquí verás lo que se acerca.
          <a class="btn btn--texto" href="#/dinero/servicios">Ir a servicios</a></p>`
      : html`<ul class="filas">
        ${cargos.map((c) => html`<li><div class="fila">
          <span class="fila__principal"><span class="fila__titulo">${c.nombre}</span>
            <span class="fila__meta">${fechaCorta(c.fecha, hoyIso)}${c.estimado ? ', estimado' : ''}${c.domiciliada ? ', domiciliado' : ''}</span></span>
          <span class="num">${c.importe === null ? 'Sin importe' : euros(c.importe)}</span>
        </div></li>`)}
      </ul>`}
  </section>`;
}

/** Pestaña «Resumen»: el mes frente al presupuesto, 12 meses, categorías y próximos cargos. */
export function Resumen({ datos, onApuntar }) {
  const { movimientos, categorias, servicios, facturas, fase } = datos;
  const NH = globalThis.NH;
  const hoyIso = hoyMadrid();
  const mesActual = hoyIso.slice(0, 7);
  const [mes, setMes] = useState(mesActual);
  const [editando, setEditando] = useState(null);
  const [todas, setTodas] = useState(false);

  const resumen = useMemo(() => NH.dinero.resumenMes(movimientos, categorias, mes), [movimientos, categorias, mes]);
  const doce = useMemo(() => NH.dinero.ultimos12(movimientos, hoyIso), [movimientos, hoyIso]);
  const cargos = useMemo(() => NH.dinero.proximos30(servicios, facturas, hoyIso), [servicios, facturas, hoyIso]);

  const filasCategoria = useMemo(() => {
    const vistas = new Set(resumen.porCategoria.map((c) => c.id));
    const resto = categorias.filter((c) => c.tipo !== 'ingreso' && !vistas.has(c.id))
      .map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo, gastado: 0, presupuesto: null, excedido: false }))
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
    return { con: resumen.porCategoria, sin: resto };
  }, [resumen, categorias]);

  if (fase === 'cargando') return html`<${Cargando} filas=${5} etiqueta="Cargando el dinero" />`;
  if (fase === 'error') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
  if (fase === 'sin_sesion') return html`<${ErrorEstado} titulo="La sesión ha caducado" texto="Vuelve a entrar con tu código para ver el dinero." />`;

  const nombreMes = capitaliza(mesLargo(mes));
  const indiceMes = doce.findIndex((d) => d.mes === mes);
  const mayor = doce.reduce((a, d) => (d.gasto > a.gasto ? d : a), doce[0]);
  const resumenGrafico = `Gasto de los últimos 12 meses. El mayor fue ${mesLargo(mayor.mes)}, con ${euros(mayor.gasto)}. ${nombreMes}: ${euros(resumen.gasto)}.`;

  const visibles = todas ? [...filasCategoria.con, ...filasCategoria.sin] : filasCategoria.con;
  const categoriaPorId = (id) => categorias.find((c) => c.id === id);

  const vacioTodo = movimientos.length === 0 && categorias.length === 0 && servicios.length === 0 && facturas.length === 0;
  if (vacioTodo) {
    return html`<${Vacio} titulo="Todavía no hay nada de dinero"
      texto="Apunta un gasto, importa el CSV de tu banco o da de alta tus servicios, y aquí verás el mes, el presupuesto y lo que viene."
      accion=${html`<${Boton} tipo="primario" icono="plus" onClick=${onApuntar}>Apuntar un gasto<//>`} />`;
  }

  return html`
    <section class="bloque" aria-labelledby="din-mes">
      <div class="dinero-mes">
        <${Boton} tipo="texto" icono="atras" etiqueta="Mes anterior" onClick=${() => setMes(NH.dinero.sumarMes(mes, -1))} />
        <h2 id="din-mes">${nombreMes}</h2>
        <${Boton} tipo="texto" icono="flecha" etiqueta="Mes siguiente" disabled=${mes >= mesActual} onClick=${() => setMes(NH.dinero.sumarMes(mes, 1))} />
      </div>
      <div class="cifras">
        <p class="cifra"><span class="cifra__valor num">${euros(resumen.gasto)}</span><span class="cifra__etiqueta">Gastado</span></p>
        ${resumen.presupuesto !== null && html`<p class="cifra"><span class="cifra__valor num">${euros(resumen.presupuesto)}</span><span class="cifra__etiqueta">Presupuesto</span></p>`}
        ${resumen.ingresos > 0 && html`<p class="cifra"><span class="cifra__valor num">${euros(resumen.ingresos)}</span><span class="cifra__etiqueta">Ingresos</span></p>`}
      </div>
      ${resumen.presupuesto !== null
        ? html`<${BarraPresupuesto} gastado=${resumen.gasto} presupuesto=${resumen.presupuesto} etiqueta=${`Gasto de ${mesLargo(mes)} frente al presupuesto`} />
          <p class=${'dinero-estado' + (resumen.restante < 0 ? ' dinero-estado--pasado' : '')}>${resumen.restante >= 0
            ? `Quedan ${euros(resumen.restante)} del presupuesto.` : `Te has pasado ${euros(-resumen.restante)} del presupuesto.`}</p>`
        : html`<p class="texto-2">Ponle un presupuesto a alguna categoría y aquí verás cuánto te queda del mes.</p>`}
      ${resumen.gasto > 0 && html`<div class="cifras cifras--pequenas">
        <p class="cifra"><span class="num">${euros(resumen.fijo)}</span><span class="cifra__etiqueta">Gastos fijos</span></p>
        <p class="cifra"><span class="num">${euros(resumen.variable)}</span><span class="cifra__etiqueta">Gastos variables</span></p>
      </div>`}
    </section>

    <section class="bloque" aria-labelledby="din-12">
      <div class="bloque__cabecera"><h2 id="din-12">Últimos 12 meses</h2></div>
      <${GraficoBarras} datos=${doce.map((d) => ({ etiqueta: mesCorto(d.mes), valor: d.gasto, texto: mesConAnio(d.mes) }))}
        destacado=${indiceMes} formato=${eurosEnteros} unidad=" €" resumen=${resumenGrafico} titulo="Gasto por mes"
        vacio=${{ titulo: 'Aún no hay gastos que dibujar', texto: 'Apunta un gasto o importa el CSV del banco y aquí verás cómo evoluciona cada mes.' }} />
    </section>

    <section class="bloque" aria-labelledby="din-cats">
      <div class="bloque__cabecera"><h2 id="din-cats">Categorías</h2></div>
      ${categorias.length === 0 ? html`<${ActivarCategorias} />` : html`
        <table class="dinero-tabla">
          <caption class="solo-lectores">Gasto de ${mesLargo(mes)} por categoría</caption>
          <thead><tr><th scope="col">Categoría</th><th scope="col" class="num">Gastado</th><th scope="col" class="num">Presupuesto</th></tr></thead>
          <tbody>
            ${visibles.map((c) => html`<tr>
              <th scope="row">
                <button type="button" class="dinero-categoria" onClick=${() => setEditando(categoriaPorId(c.id))} disabled=${!c.id}
                  aria-label=${c.id ? `Editar ${c.nombre}` : null}>${c.nombre}</button>
                ${c.presupuesto > 0 && html`<${BarraPresupuesto} gastado=${c.gastado} presupuesto=${c.presupuesto} etiqueta=${`${c.nombre}: gasto frente al presupuesto`} />`}
              </th>
              <td class=${'num' + (c.excedido ? ' dinero-pasado' : '')}>${euros(c.gastado)}</td>
              <td class="num texto-2">${c.presupuesto > 0 ? euros(c.presupuesto) : 'Sin límite'}</td>
            </tr>`)}
          </tbody>
        </table>
        ${visibles.length === 0 && html`<p class="texto-2">Este mes no hay gastos en ninguna categoría.</p>`}
        ${filasCategoria.sin.length > 0 && html`<div class="bloque__pie"><${Boton} tipo="texto" onClick=${() => setTodas(!todas)}>
          ${todas ? 'Ocultar las categorías sin movimiento' : `Ver las ${filasCategoria.sin.length} categorías sin movimiento`}<//></div>`}
        <p class="texto-2"><${Icono} nombre="info" tam=${16} /> Toca una categoría para ponerle presupuesto o palabras clave.</p>`}
    </section>

    <${Cargos30} cargos=${cargos} hoyIso=${hoyIso} />
    <${HojaCategoria} categoria=${editando} onCerrar=${() => setEditando(null)} />`;
}
