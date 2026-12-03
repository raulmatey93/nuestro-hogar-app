import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton } from '../ui/controls.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { sincronizar } from '../store.js';
import { hoyMadrid, fechaCorta } from '../lib/dates.js';
import { euros } from '../lib/format.js';
import { mesLargo, capitaliza, nombrePersona } from './dinero-comun.js';
import { ImportarCsv } from './dinero-importar.js';

const POR_PAGINA = 40;
const ORIGEN = { csv: 'Banco', compra: 'Compra', factura: 'Factura' };

function Filtro({ etiqueta, valor, onCambio, opciones }) {
  return html`<label class="campo dinero-filtro"><span class="campo__etiqueta">${etiqueta}</span>
    <select class="campo__control" value=${valor} onChange=${(e) => onCambio(e.currentTarget.value)}>
      ${opciones.map(([v, t]) => html`<option value=${v} selected=${v === valor}>${t}</option>`)}
    </select></label>`;
}

/** Pestaña «Movimientos»: filtros por mes, categoría y persona, alta rápida e importación del CSV. */
export function Movimientos({ datos, onApuntar, onEditar }) {
  const { movimientos, categorias, personas, fase } = datos;
  const hoyIso = hoyMadrid();
  const [mes, setMes] = useState(hoyIso.slice(0, 7));
  const [categoria, setCategoria] = useState('');
  const [persona, setPersona] = useState('');
  const [limite, setLimite] = useState(POR_PAGINA);
  const [importando, setImportando] = useState(false);

  const meses = useMemo(() => {
    const s = new Set([hoyIso.slice(0, 7), ...movimientos.filter((m) => m.fecha).map((m) => m.fecha.slice(0, 7))]);
    return [...s].sort().reverse();
  }, [movimientos, hoyIso]);

  const lista = useMemo(() => movimientos
    .filter((m) => (!mes || (m.fecha || '').slice(0, 7) === mes) && (!categoria || (categoria === '-' ? !m.categoriaId : m.categoriaId === categoria)) &&
      (!persona || (persona === '-' ? !m.personaId : m.personaId === persona)))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.creado || '').localeCompare(String(a.creado || ''))),
  [movimientos, mes, categoria, persona]);
  const total = useMemo(() => lista.reduce((s, m) => s + (typeof m.importe === 'number' ? m.importe : 0), 0), [lista]);
  const nombreCategoria = (id) => (categorias.find((c) => c.id === id) || {}).nombre || '';

  if (importando) {
    return html`<${ImportarCsv} datos=${datos} onTerminar=${() => setImportando(false)} />`;
  }

  const importar = html`<div class="dinero-acciones"><${Boton} icono="archivo" onClick=${() => setImportando(true)}>Importar CSV del banco<//></div>`;
  const ambas = html`<div class="dinero-acciones">
    <${Boton} tipo="primario" icono="plus" onClick=${onApuntar}>Apuntar gasto<//>
    <${Boton} icono="archivo" onClick=${() => setImportando(true)}>Importar CSV del banco<//>
  </div>`;

  if (movimientos.length === 0) {
    if (fase === 'cargando') return html`<${Cargando} filas=${4} etiqueta="Cargando los movimientos" />`;
    if (fase === 'error') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    return html`<${Vacio} titulo="Todavía no hay movimientos"
      texto="Apunta un gasto en dos toques o importa el CSV que descargas de la web de tu banco. Lo que ya hayas importado no se duplica."
      accion=${ambas} />`;
  }

  return html`
    ${importar}
    <section class="bloque" aria-label="Filtros">
      <div class="dinero-filtros">
        <${Filtro} etiqueta="Mes" valor=${mes} onCambio=${(v) => { setMes(v); setLimite(POR_PAGINA); }}
          opciones=${[['', 'Todos los meses'], ...meses.map((m) => [m, capitaliza(mesLargo(m))])]} />
        <${Filtro} etiqueta="Categoría" valor=${categoria} onCambio=${(v) => { setCategoria(v); setLimite(POR_PAGINA); }}
          opciones=${[['', 'Todas'], ['-', 'Sin categoría'], ...categorias.map((c) => [c.id, c.nombre])]} />
        ${personas.length > 0 && html`<${Filtro} etiqueta="Persona" valor=${persona} onCambio=${(v) => { setPersona(v); setLimite(POR_PAGINA); }}
          opciones=${[['', 'Todas'], ['-', 'Sin persona'], ...personas.map((p) => [p.id, p.nombre])]} />`}
      </div>
    </section>
    <section class="bloque" aria-label="Movimientos">
      <p class="cifra"><span class="cifra__valor num">${euros(total)}</span>
        <span class="cifra__etiqueta">${lista.length} ${lista.length === 1 ? 'movimiento' : 'movimientos'}, balance de lo filtrado</span></p>
      ${lista.length === 0
        ? html`<${Vacio} titulo="Nada con estos filtros" texto="Prueba con otro mes o categoría." />`
        : html`<ul class="filas">
          ${lista.slice(0, limite).map((m) => html`<li><button type="button" class="fila fila--boton" onClick=${() => onEditar(m)}>
            <span class="fila__principal"><span class="fila__titulo">${m.concepto || 'Sin concepto'}</span>
              <span class="dinero-meta">
                <span>${fechaCorta(m.fecha, hoyIso)}</span>
                ${nombreCategoria(m.categoriaId) && html`<span>${nombreCategoria(m.categoriaId)}</span>`}
                ${nombrePersona(personas, m.personaId) && html`<span>${nombrePersona(personas, m.personaId)}</span>`}
                ${ORIGEN[m.origen] && html`<span>${ORIGEN[m.origen]}</span>`}
              </span></span>
            <span class=${'num' + (m.importe > 0 ? ' dinero-ingreso' : '')}>${euros(m.importe)}</span>
          </button></li>`)}
        </ul>`}
      ${lista.length > limite && html`<${Boton} onClick=${() => setLimite(limite + POR_PAGINA)}>Ver más movimientos<//>`}
    </section>`;
}
