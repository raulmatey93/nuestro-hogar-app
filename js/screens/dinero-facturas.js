import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { Icono } from '../ui/icons.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { GraficoBarras } from '../ui/grafico-barras.js';
import { insertar, cambiar, eliminar, sincronizar } from '../store.js';
import { hoyMadrid, fechaCorta } from '../lib/dates.js';
import { euros, numero } from '../lib/format.js';
import { leerImporte, aTexto, mesCorto, mesLargo, mesConAnio, ETIQUETA_ESTADO } from './dinero-comun.js';

const vacia = (servicioId) => ({
  id: null, servicioId, numero: '', emision: '', periodoDesde: '', periodoHasta: '', cargoPrevisto: '', importe: '', consumo: '', pdfUrl: '', notas: '',
});
const desdeFactura = (f) => ({
  id: f.id, servicioId: f.servicioId || '', numero: f.numero || '', emision: f.emision || '', periodoDesde: f.periodoDesde || '',
  periodoHasta: f.periodoHasta || '', cargoPrevisto: f.cargoPrevisto || '', importe: aTexto(f.importe), consumo: aTexto(f.consumo),
  pdfUrl: f.pdfUrl || '', notas: f.notas || '',
});
const referencia = (f) => f.periodoHasta || f.emision || f.cargoPrevisto || f.fechaPago || '';

/** Confirmar el pago con un toque: fecha de pago y, si hay importe, el gasto correspondiente (origen factura). */
export function confirmarPago(f, servicio, hoyIso) {
  const fecha = f.cargoPrevisto && f.cargoPrevisto <= hoyIso ? f.cargoPrevisto : hoyIso;
  let movimientoId = f.movimientoId || '';
  if (!movimientoId && typeof f.importe === 'number' && f.importe > 0) {
    movimientoId = insertar('Movimientos', {
      fecha, importe: -f.importe, concepto: `${servicio ? servicio.nombre : 'Factura'}${f.numero ? ' ' + f.numero : ''}`,
      categoriaId: (servicio && servicio.categoriaId) || '', personaId: '', metodo: '', origen: 'factura', huella: '', facturaId: f.id, notas: '',
    });
  }
  cambiar('Facturas', f.id, { fechaPago: fecha, movimientoId, estado: '' });
}

function textoPeriodo(f, hoyIso) {
  if (f.periodoDesde && f.periodoHasta) return `${fechaCorta(f.periodoDesde, hoyIso)} a ${fechaCorta(f.periodoHasta, hoyIso)}`;
  if (f.emision) return `Emitida el ${fechaCorta(f.emision, hoyIso)}`;
  if (f.cargoPrevisto) return `Cargo el ${fechaCorta(f.cargoPrevisto, hoyIso)}`;
  return 'Sin fechas';
}

function textoAnomalia(a) {
  if (a.tipo === 'cambio-precio') return `Cambio de precio: antes ${euros(a.referencia)}.`;
  return `Sube un ${numero(Math.round(a.variacion * 100))} % sobre lo habitual (${euros(a.referencia)}).`;
}

function HojaFactura({ abierta, factura, servicios, movimientos, hoyIso, onCerrar }) {
  const [f, setF] = useState(vacia(''));
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!abierta) return;
    setError(null);
    setF(factura && factura.id ? desdeFactura(factura) : vacia((factura && factura.servicioId) || (servicios[0] && servicios[0].id) || ''));
  }, [abierta, factura && factura.id]);

  const servicio = servicios.find((s) => s.id === f.servicioId);
  const poner = (k) => (e) => { setError(null); setF((p) => ({ ...p, [k]: e.currentTarget.value })); };
  const errorDe = (campo) => (error && error.campo === campo ? error.msg : '');

  const guardar = () => {
    if (!servicio) { setError({ campo: 'servicio', msg: 'Elige a qué servicio pertenece.' }); return; }
    const importe = f.importe.trim() === '' ? null : leerImporte(f.importe);
    if (importe === null || importe <= 0) { setError({ campo: 'importe', msg: 'Escribe el importe de la factura, por ejemplo 62,15.' }); return; }
    const consumo = f.consumo.trim() === '' ? null : leerImporte(f.consumo);
    if (f.consumo.trim() !== '' && consumo === null) { setError({ campo: 'consumo', msg: 'Escribe el consumo como número, o déjalo vacío.' }); return; }
    if ((f.periodoDesde && !f.periodoHasta) || (!f.periodoDesde && f.periodoHasta)) { setError({ campo: 'periodo', msg: 'Indica el principio y el final del periodo, o ninguno.' }); return; }
    if (f.periodoDesde && f.periodoHasta < f.periodoDesde) { setError({ campo: 'periodo', msg: 'El periodo termina antes de empezar.' }); return; }
    if (f.pdfUrl.trim() && !/^https?:\/\/\S+$/i.test(f.pdfUrl.trim())) { setError({ campo: 'pdf', msg: 'El enlace debe empezar por https://' }); return; }
    const campos = {
      servicioId: f.servicioId, numero: f.numero.trim(), emision: f.emision || null, periodoDesde: f.periodoDesde || null,
      periodoHasta: f.periodoHasta || null, cargoPrevisto: f.cargoPrevisto || null, importe, consumo, pdfUrl: f.pdfUrl.trim(), notas: f.notas.trim(),
    };
    if (f.id) cambiar('Facturas', f.id, campos);
    else insertar('Facturas', { ...campos, fechaPago: null, estado: '', gmailId: '', origen: 'manual', confianza: '', movimientoId: '' });
    onCerrar();
  };

  const quitarPago = () => {
    const m = movimientos.find((x) => x.id === (factura && factura.movimientoId));
    if (m && m.origen === 'factura' && !m.huella) eliminar('Movimientos', m.id);
    cambiar('Facturas', f.id, { fechaPago: null, movimientoId: '', estado: '' });
    onCerrar();
  };
  const borrar = () => {
    const m = movimientos.find((x) => x.id === (factura && factura.movimientoId));
    if (m && m.origen === 'factura' && !m.huella) eliminar('Movimientos', m.id);
    eliminar('Facturas', f.id);
    onCerrar();
  };
  const pagada = !!(factura && factura.id && (factura.fechaPago || factura.movimientoId));

  return html`<${Hoja} abierta=${abierta} titulo=${f.id ? 'Factura' : 'Añadir factura'} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    <div class="dinero-hoja">
      <div class="campo"><span class="campo__etiqueta">Servicio</span>
        <div class="chips" role="group" aria-label="Servicio">
          ${servicios.map((s) => html`<${Chip} activo=${f.servicioId === s.id} onClick=${() => { setError(null); setF((p) => ({ ...p, servicioId: s.id })); }}>${s.nombre}<//>`)}
        </div>
        <p class=${'campo__ayuda' + (errorDe('servicio') ? ' campo__ayuda--error' : '')}>${errorDe('servicio')}</p>
      </div>
      <div class="dinero-hoja__par">
        <${Campo} etiqueta="Importe (€)" name="fac-importe" value=${f.importe} inputmode="decimal" autocomplete="off" onInput=${poner('importe')} error=${errorDe('importe')} />
        <${Campo} etiqueta=${servicio && servicio.unidadConsumo ? `Consumo (${servicio.unidadConsumo})` : 'Consumo'} name="fac-consumo" value=${f.consumo}
          inputmode="decimal" autocomplete="off" onInput=${poner('consumo')} error=${errorDe('consumo')} />
      </div>
      <div class="dinero-hoja__par">
        <${Campo} etiqueta="Periodo desde" name="fac-desde" type="date" value=${f.periodoDesde} onInput=${poner('periodoDesde')} />
        <${Campo} etiqueta="Periodo hasta" name="fac-hasta" type="date" value=${f.periodoHasta} onInput=${poner('periodoHasta')} error=${errorDe('periodo')} />
      </div>
      <div class="dinero-hoja__par">
        <${Campo} etiqueta="Fecha de emisión" name="fac-emision" type="date" value=${f.emision} onInput=${poner('emision')} />
        <${Campo} etiqueta="Cargo previsto" name="fac-cargo" type="date" value=${f.cargoPrevisto} onInput=${poner('cargoPrevisto')} />
      </div>
      <${Campo} etiqueta="Número de factura" name="fac-numero" value=${f.numero} autocomplete="off" onInput=${poner('numero')} />
      <${Campo} etiqueta="Enlace al PDF" name="fac-pdf" type="url" value=${f.pdfUrl} autocomplete="off" placeholder="https://" onInput=${poner('pdfUrl')}
        error=${errorDe('pdf')} ayuda=${errorDe('pdf') ? '' : 'Un enlace de Drive o de tu proveedor; no se sube el archivo.'} />
      <${Campo} etiqueta="Notas" name="fac-notas" multilinea value=${f.notas} onInput=${poner('notas')} />
      ${f.id && factura.pdfUrl && html`<a class="btn btn--texto" href=${factura.pdfUrl} target="_blank" rel="noopener noreferrer"><${Icono} nombre="externo" tam=${16} />Abrir el PDF</a>`}
      ${f.id && pagada && html`<${Boton} tipo="texto" icono="deshacer" onClick=${quitarPago}>Quitar el pago (no se pagó)<//>`}
      ${f.id && html`<${Boton} tipo="texto" icono="basura" class="dinero-peligro" onClick=${borrar}>Eliminar factura<//>`}
    </div>
  <//>`;
}

function PanelGrafico({ id, titulo, datos, unidad, vacio, nota }) {
  return html`<section class="bloque" aria-labelledby=${id}>
    <div class="bloque__cabecera"><h2 id=${id}>${titulo}</h2></div>
    <${GraficoBarras} datos=${datos} unidad=${unidad} minimo=${2} nota=${nota} vacio=${vacio}
      formato=${(n) => numero(Math.round(n))} destacado=${datos.length - 1}
      resumen=${`${titulo}: ${datos.map((d) => `${d.texto} ${d.valor === null ? 'sin datos' : numero(Math.round(d.valor)) + unidad}`).join(', ')}.`} />
  </section>`;
}

/** Pestaña «Facturas»: lo que falta por confirmar, y por servicio su histórico con consumo e importe en paneles separados. */
export function Facturas({ datos }) {
  const { movimientos, servicios, facturas, fase } = datos;
  const NH = globalThis.NH;
  const hoyIso = hoyMadrid();
  const [sel, setSel] = useState('');
  const [edicion, setEdicion] = useState(null);
  const [abierta, setAbierta] = useState(false);

  const ordenados = useMemo(() => [...servicios].sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es')), [servicios]);
  const servicioActual = ordenados.find((s) => s.id === sel) || ordenados.find((s) => facturas.some((f) => f.servicioId === s.id)) || ordenados[0];
  const estado = (f) => NH.dinero.estadoFactura(f, servicios.find((s) => s.id === f.servicioId), movimientos, hoyIso);

  const pendientes = useMemo(() => facturas.filter((f) => estado(f) !== 'pagada')
    .sort((a, b) => String(a.cargoPrevisto || '9999').localeCompare(String(b.cargoPrevisto || '9999'))), [facturas, servicios, movimientos, hoyIso]);
  const deServicio = useMemo(() => (servicioActual ? facturas.filter((f) => f.servicioId === servicioActual.id)
    .sort((a, b) => String(referencia(b)).localeCompare(String(referencia(a)))) : []), [facturas, servicioActual && servicioActual.id]);
  const prorrateo = useMemo(() => NH.dinero.prorrateoMensual(deServicio).slice(-12), [deServicio]);

  const abrir = (f) => { setEdicion(f); setAbierta(true); };
  const cerrar = () => setAbierta(false);

  if (servicios.length === 0 && facturas.length === 0) {
    if (fase === 'cargando') return html`<${Cargando} filas=${4} etiqueta="Cargando las facturas" />`;
    if (fase === 'error') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    return html`<${Vacio} titulo="Primero, tus servicios"
      texto="Las facturas cuelgan de un servicio (luz, agua, internet...). Da de alta el primero y vuelve aquí para ir apuntando sus facturas mes a mes."
      accion=${html`<a class="btn btn--primario" href="#/dinero/servicios">Añadir un servicio</a>`} />`;
  }

  const hayConsumo = prorrateo.some((p) => p.consumo !== null);
  const unidad = (servicioActual && servicioActual.unidadConsumo) || '';
  const datosImporte = prorrateo.map((p) => ({ etiqueta: mesCorto(p.mes), texto: mesConAnio(p.mes), valor: p.importe, parcial: !p.completo }));
  const datosConsumo = prorrateo.map((p) => ({ etiqueta: mesCorto(p.mes), texto: mesConAnio(p.mes), valor: p.consumo, parcial: !p.completo }));
  const nota = 'Cada factura se reparte por los días de su periodo. Las barras a rayas son meses a los que aún les faltan días por facturar.';

  return html`
    <div class="dinero-acciones"><${Boton} tipo="primario" icono="plus" disabled=${servicios.length === 0} onClick=${() => abrir({ servicioId: servicioActual && servicioActual.id })}>Añadir factura<//></div>

    ${pendientes.length > 0 && html`<section class="bloque" aria-labelledby="fac-pend">
      <div class="bloque__cabecera"><h2 id="fac-pend">Por pagar o confirmar</h2></div>
      <ul class="filas">
        ${pendientes.map((f) => {
          const s = servicios.find((x) => x.id === f.servicioId);
          const e = estado(f);
          return html`<li><div class="fila">
            <button type="button" class="dinero-fila-texto" onClick=${() => abrir(f)}>
              <span class="fila__principal"><span class="fila__titulo">${s ? s.nombre : 'Factura'}</span>
                <span class="dinero-meta"><span>${f.cargoPrevisto ? `Cargo ${fechaCorta(f.cargoPrevisto, hoyIso)}` : 'Sin fecha de cargo'}</span>
                  <span>${ETIQUETA_ESTADO[e]}</span></span></span>
              <span class="num">${typeof f.importe === 'number' ? euros(f.importe) : 'Sin importe'}</span>
            </button>
            <${Boton} icono="check" onClick=${() => confirmarPago(f, s, hoyIso)}>${e === 'cargada_sin_confirmar' ? 'Confirmar' : 'Pagada'}<//>
          </div></li>`;
        })}
      </ul>
    </section>`}

    ${servicios.length > 0 && html`<section class="bloque" aria-labelledby="fac-serv">
      <div class="bloque__cabecera"><h2 id="fac-serv">Histórico por servicio</h2></div>
      <div class="chips chips--desliza" role="group" aria-label="Servicio">
        ${ordenados.map((s) => html`<${Chip} activo=${servicioActual && servicioActual.id === s.id} onClick=${() => setSel(s.id)}>${s.nombre}<//>`)}
      </div>
      ${deServicio.length === 0
        ? html`<${Vacio} titulo=${`Todavía no hay facturas de ${servicioActual.nombre}`}
            texto="Añade la primera con su periodo, su importe y su consumo, y aquí quedará el histórico mes a mes."
            accion=${html`<${Boton} icono="plus" onClick=${() => abrir({ servicioId: servicioActual.id })}>Añadir factura<//>`} />`
        : html`<ul class="filas">
          ${deServicio.map((f) => {
            const e = estado(f);
            const a = NH.dinero.anomalia(f, deServicio, servicioActual);
            return html`<li><button type="button" class="fila fila--boton" onClick=${() => abrir(f)}>
              <span class="fila__principal"><span class="fila__titulo">${textoPeriodo(f, hoyIso)}</span>
                <span class="dinero-meta">
                  ${f.numero && html`<span>Factura ${f.numero}</span>`}
                  ${typeof f.consumo === 'number' && html`<span>${numero(f.consumo)} ${unidad}</span>`}
                  <span>${ETIQUETA_ESTADO[e]}</span>
                </span>
                ${a && html`<span class="dinero-anomalia"><${Icono} nombre="alerta" tam=${14} />${textoAnomalia(a)}</span>`}
              </span>
              <span class="num">${typeof f.importe === 'number' ? euros(f.importe) : ''}</span>
              ${e === 'vencida' ? html`<span class="marca-urgente">Vencida</span>` : e === 'pagada' ? html`<span class="marca">Pagada</span>` : null}
            </button></li>`;
          })}
        </ul>`}
    </section>`}

    ${servicioActual && deServicio.length > 0 && html`
      <${PanelGrafico} id="fac-importe" titulo=${`Importe al mes de ${servicioActual.nombre}`} datos=${datosImporte} unidad=" €" nota=${nota}
        vacio=${{ titulo: 'Faltan facturas para dibujar el importe', texto: 'Con facturas de al menos dos meses, o una que cruce de un mes a otro, empieza a verse la evolución. Indica siempre el periodo facturado.' }} />
      ${hayConsumo
        ? html`<${PanelGrafico} id="fac-consumo" titulo=${`Consumo al mes${unidad ? ` (${unidad})` : ''}`} datos=${datosConsumo} unidad=${unidad ? ` ${unidad}` : ''} nota=${nota}
            vacio=${{ titulo: 'Faltan facturas para dibujar el consumo', texto: 'Apunta el consumo de al menos dos meses y su periodo para ver la evolución.' }} />`
        : html`<section class="bloque" aria-labelledby="fac-consumo"><div class="bloque__cabecera"><h2 id="fac-consumo">Consumo</h2></div>
            <p class="texto-2">Ninguna factura de ${servicioActual.nombre} tiene consumo apuntado${unidad ? '' : ' (y el servicio no tiene unidad de consumo)'}. Añádelo al editar la factura para ver su evolución.</p></section>`}`}

    <${HojaFactura} abierta=${abierta} factura=${edicion} servicios=${ordenados} movimientos=${movimientos} hoyIso=${hoyIso} onCerrar=${cerrar} />`;
}
