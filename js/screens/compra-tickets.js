import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { llamar } from '../api.js';
import { useTabla, sincronizar } from '../store.js';
import { fechaLarga, hoyMadrid } from '../lib/dates.js';
import { euros, numero } from '../lib/format.js';
import { capitaliza } from '../lib/compra.js';

// Una tanda de Gmail (leer, convertir los PDF, importar) puede tardar unos 4 min en Apps Script.
const TIEMPO_TANDA = 330000;
const MAX_TANDAS = 40;
const MAX_VISIBLES = 8;
const CAMPOS = ['leidos', 'importados', 'repetidos', 'lineas', 'productosNuevos'];

/** «Jueves 3 de diciembre», con el año si no es el actual. */
const fecha = (iso, hoyIso) => capitaliza(fechaLarga(iso)) + (String(iso).slice(0, 4) !== hoyIso.slice(0, 4) ? ` de ${String(iso).slice(0, 4)}` : '');
const plural = (n, uno, varios) => `${numero(n)} ${n === 1 ? uno : varios}`;
const esNum = (v) => typeof v === 'number' && Number.isFinite(v);

function lineasDe(ticket) {
  let l = ticket && ticket.lineas;
  if (typeof l === 'string') { try { l = JSON.parse(l); } catch { l = null; } }
  return Array.isArray(l) ? l : [];
}

/** Repite tickets.importar mientras el servidor diga que quedan correos, y acumula el resumen. */
function useImportar() {
  const [s, setS] = useState({ estado: 'inicial', resumen: null, error: null });

  const importar = async () => {
    const acc = { leidos: 0, importados: 0, repetidos: 0, lineas: 0, productosNuevos: 0, revisar: [] };
    setS({ estado: 'importando', resumen: { ...acc }, error: null });
    let siguiente = null;
    try {
      for (let i = 0; i < MAX_TANDAS; i++) {
        const r = await llamar('tickets.importar', { siguiente }, { tiempoMaxMs: TIEMPO_TANDA });
        const z = (r && r.resumen) || {};
        for (const k of CAMPOS) acc[k] += esNum(z[k]) ? z[k] : 0;
        acc.revisar = acc.revisar.concat(Array.isArray(z.revisar) ? z.revisar : []);
        setS({ estado: 'importando', resumen: { ...acc }, error: null });
        if (!r || !r.quedan) break;
        siguiente = r.siguiente || null;
      }
      await Promise.resolve(sincronizar()).catch(() => {});
      setS({ estado: 'hecho', resumen: acc, error: null });
    } catch (error) {
      await Promise.resolve(sincronizar()).catch(() => {});
      setS({ estado: 'error', resumen: acc, error });
    }
  };

  return { ...s, importar };
}

function TicketHoja({ ticket, productos, onCerrar }) {
  const porId = new Map(productos.map((p) => [p.id, p]));
  const lineas = ticket ? lineasDe(ticket) : [];
  const detalle = (l) => {
    if (!esNum(l.precioUnidad)) return null;
    if (l.unidad === 'kg') return `${numero(l.cantidad)} kg a ${euros(l.precioUnidad)} el kilo`;
    return esNum(l.cantidad) && l.cantidad !== 1 ? `${numero(l.cantidad)} unidades a ${euros(l.precioUnidad)}` : null;
  };
  return html`<${Hoja} abierta=${!!ticket} titulo=${ticket ? fecha(ticket.fecha, hoyMadrid()) : ''} onCerrar=${onCerrar}>
    ${ticket && html`
      ${ticket.estado === 'revisar' && html`<p class="nota nota--aviso"><${Icono} nombre="alerta" tam=${16} />Revisa este ticket: ${ticket.motivo || 'no se ha leído entero'}.</p>`}
      <ul class="filas">
        ${lineas.map((l) => {
          const p = porId.get(l.productoId);
          const d = detalle(l);
          return html`<li><div class="fila">
            <span class="fila__principal">
              <span class="fila__titulo">${(p && p.nombre) || l.nombre}</span>
              ${d && html`<span class="fila__meta num">${d}</span>`}
            </span>
            ${esNum(l.importe) && html`<span class="compra-fila__coste num">${euros(l.importe)}</span>`}
          </div></li>`;
        })}
      </ul>
      <div class="ticket__total">
        <span>Total${ticket.hora ? `, a las ${ticket.hora}` : ''}</span>
        <span class="num">${esNum(ticket.total) ? euros(ticket.total) : 'sin total'}</span>
      </div>
    `}
  <//>`;
}

function Resumen({ resumen, estado }) {
  if (!resumen) return null;
  const partes = [
    plural(resumen.importados, 'ticket nuevo', 'tickets nuevos'),
    resumen.productosNuevos ? plural(resumen.productosNuevos, 'producto nuevo', 'productos nuevos') : null,
    resumen.repetidos ? `${plural(resumen.repetidos, 'ya estaba', 'ya estaban')}` : null,
  ].filter(Boolean);
  const texto = estado === 'importando'
    ? `Leyendo el correo: ${plural(resumen.leidos, 'correo leído', 'correos leídos')}, ${partes.join(', ')}.`
    : resumen.leidos === 0 && resumen.importados === 0
      ? 'No hay tickets nuevos en el correo.'
      : `Listo: ${partes.join(', ')}.`;
  return html`<p class="texto-2" role="status">${texto}</p>
    ${estado !== 'importando' && resumen.revisar.length > 0 && html`<p class="nota nota--aviso">
      <${Icono} nombre="alerta" tam=${16} />${plural(resumen.revisar.length, 'ticket necesita', 'tickets necesitan')} revisión: no cuadra la suma, no se ha podido leer o el remitente no está verificado.</p>`}`;
}

/** Bloque de tickets de Mercadona en Compra › Historial: importar desde Gmail y ver cada ticket. */
export function TicketsMercadona() {
  const tickets = useTabla('Tickets');
  const productos = useTabla('Productos');
  const imp = useImportar();
  const [abierto, setAbierto] = useState(null);
  const [todos, setTodos] = useState(false);
  const hoyIso = hoyMadrid();

  const ordenados = useMemo(() => tickets.slice().sort((a, b) =>
    String(b.fecha).localeCompare(String(a.fecha)) || String(b.hora || '').localeCompare(String(a.hora || ''))), [tickets]);
  const mes = hoyIso.slice(0, 7);
  const delMes = ordenados.filter((t) => String(t.fecha).slice(0, 7) === mes && esNum(t.total));
  const gastoMes = delMes.reduce((s, t) => s + t.total, 0);
  const conTotal = ordenados.filter((t) => esNum(t.total));
  const medio = conTotal.length ? conTotal.reduce((s, t) => s + t.total, 0) / conTotal.length : null;
  const ocupado = imp.estado === 'importando';

  let error = null;
  if (imp.estado === 'error') {
    const e = imp.error || {};
    error = e.red
      ? 'Se ha cortado la conexión mientras se leía el correo. Vuelve a pulsar: lo ya importado no se repite.'
      : (e.message || 'No se ha podido leer el correo.');
  }

  return html`<section class="bloque" aria-labelledby="tickets-titulo" aria-busy=${ocupado ? 'true' : 'false'}>
    <div class="bloque__cabecera"><h2 id="tickets-titulo" class="compra-grupo">Tickets de Mercadona</h2></div>
    ${ordenados.length === 0
      ? html`<p class="texto-2">Trae los tickets que Mercadona manda a tu Gmail, también los de la papelera. Con ellos salen los precios, los productos habituales y lo que cuesta la lista.</p>`
      : html`<div class="cifras">
          <p class="cifra"><span class="cifra__valor num">${euros(gastoMes)}</span><span class="cifra__etiqueta">este mes, ${plural(delMes.length, 'ticket', 'tickets')}</span></p>
          ${medio !== null && html`<p class="cifra"><span class="cifra__valor num">${euros(medio)}</span><span class="cifra__etiqueta">ticket medio</span></p>`}
        </div>
        <ul class="filas">
          ${(todos ? ordenados : ordenados.slice(0, MAX_VISIBLES)).map((t) => html`<li>
            <button type="button" class="fila fila--boton" onClick=${() => setAbierto(t)}>
              <span class="fila__principal">
                <span class="fila__titulo">${fecha(t.fecha, hoyIso)}</span>
                <span class="fila__meta">${plural(lineasDe(t).length, 'producto', 'productos')}</span>
              </span>
              ${t.estado === 'revisar' && html`<span class="marca-urgente">revisar</span>`}
              <span class="compra-fila__coste num">${esNum(t.total) ? euros(t.total) : ''}</span>
            </button>
          </li>`)}
        </ul>
        ${!todos && ordenados.length > MAX_VISIBLES && html`<${Boton} tipo="texto" onClick=${() => setTodos(true)}>Ver los ${numero(ordenados.length)} tickets<//>`}`}
    <${Resumen} resumen=${imp.resumen} estado=${imp.estado} />
    ${error && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre=${imp.error && imp.error.red ? 'sin-conexion' : 'alerta'} tam=${16} />${error}</p>`}
    <div class="bloque__pie">
      <${Boton} icono="correo" ocupado=${ocupado} disabled=${ocupado} onClick=${imp.importar}>
        ${ocupado ? 'Leyendo el correo…' : ordenados.length ? 'Buscar tickets nuevos' : 'Importar desde Gmail'}<//>
    </div>
    <${TicketHoja} ticket=${abierto} productos=${productos} onCerrar=${() => setAbierto(null)} />
  </section>`;
}
