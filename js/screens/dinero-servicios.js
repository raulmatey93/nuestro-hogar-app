import { html, useEffect, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip, Interruptor } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { insertar, cambiar, eliminar, sincronizar } from '../store.js';
import { hoyMadrid, fechaCorta } from '../lib/dates.js';
import { euros } from '../lib/format.js';
import { TIPOS_SERVICIO, PERIODICIDADES, etiquetaDe, leerImporte, aTexto, categoriasDeGasto } from './dinero-comun.js';

const vacio = () => ({
  id: null, nombre: '', tipo: 'luz', proveedor: '', periodicidad: 'mensual', diaCargo: '', importeEstimado: '', unidadConsumo: '',
  renovacion: '', permanenciaHasta: '', categoriaId: '', domiciliada: false, activo: true,
});
const desde = (s) => ({
  id: s.id, nombre: s.nombre || '', tipo: s.tipo || 'otro', proveedor: s.proveedor || '', periodicidad: s.periodicidad || 'mensual',
  diaCargo: typeof s.diaCargo === 'number' ? String(s.diaCargo) : '', importeEstimado: aTexto(s.importeEstimado), unidadConsumo: s.unidadConsumo || '',
  renovacion: s.renovacion || '', permanenciaHasta: s.permanenciaHasta || '', categoriaId: s.categoriaId || '',
  domiciliada: !!s.domiciliada, activo: s.activo !== false,
});

function HojaServicio({ abierta, servicio, categorias, facturas, onCerrar }) {
  const [f, setF] = useState(vacio());
  const [error, setError] = useState(null);
  const [borrando, setBorrando] = useState(false);
  useEffect(() => {
    if (!abierta) return;
    setError(null); setBorrando(false);
    setF(servicio && servicio.id ? desde(servicio) : vacio());
  }, [abierta, servicio && servicio.id]);

  const poner = (k) => (v) => { setError(null); setF((p) => ({ ...p, [k]: v })); };
  const texto = (k) => (e) => poner(k)(e.currentTarget.value);
  const errorDe = (campo) => (error && error.campo === campo ? error.msg : '');
  const suyas = servicio && servicio.id ? facturas.filter((x) => x.servicioId === servicio.id) : [];

  const guardar = () => {
    if (!f.nombre.trim()) { setError({ campo: 'nombre', msg: 'Ponle un nombre, por ejemplo «Luz de casa».' }); return; }
    let dia = null;
    if (f.diaCargo.trim() !== '') {
      dia = Number(f.diaCargo);
      if (!Number.isInteger(dia) || dia < 1 || dia > 31) { setError({ campo: 'dia', msg: 'El día de cargo va del 1 al 31.' }); return; }
    }
    const importe = f.importeEstimado.trim() === '' ? null : leerImporte(f.importeEstimado);
    if (f.importeEstimado.trim() !== '' && importe === null) { setError({ campo: 'importe', msg: 'Escribe un importe, por ejemplo 45,90, o déjalo vacío.' }); return; }
    const campos = {
      nombre: f.nombre.trim(), tipo: f.tipo, proveedor: f.proveedor.trim(), periodicidad: f.periodicidad, diaCargo: dia, importeEstimado: importe,
      unidadConsumo: f.unidadConsumo.trim(), renovacion: f.renovacion || null, permanenciaHasta: f.permanenciaHasta || null,
      categoriaId: f.categoriaId, domiciliada: f.domiciliada, activo: f.activo,
    };
    if (f.id) cambiar('Servicios', f.id, campos);
    else insertar('Servicios', { ...campos, documentoId: '', reglaCorreo: null, enCalendario: false, notas: '' });
    onCerrar();
  };
  const borrar = () => {
    suyas.forEach((x) => eliminar('Facturas', x.id));
    eliminar('Servicios', f.id);
    onCerrar();
  };

  return html`<${Hoja} abierta=${abierta} titulo=${f.id ? f.nombre || 'Servicio' : 'Añadir servicio'} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    <div class="dinero-hoja">
      <${Campo} etiqueta="Nombre" name="srv-nombre" value=${f.nombre} autocomplete="off" onInput=${texto('nombre')} error=${errorDe('nombre')} />
      <div class="campo"><span class="campo__etiqueta">Tipo</span>
        <div class="chips" role="group" aria-label="Tipo de servicio">
          ${TIPOS_SERVICIO.map(([k, t]) => html`<${Chip} activo=${f.tipo === k} onClick=${() => poner('tipo')(k)}>${t}<//>`)}
        </div></div>
      <${Campo} etiqueta="Proveedor" name="srv-proveedor" value=${f.proveedor} autocomplete="off" onInput=${texto('proveedor')} />
      <div class="campo"><span class="campo__etiqueta">Cada cuánto se cobra</span>
        <div class="chips" role="group" aria-label="Periodicidad">
          ${PERIODICIDADES.map(([k, t]) => html`<${Chip} activo=${f.periodicidad === k} onClick=${() => poner('periodicidad')(k)}>${t}<//>`)}
        </div></div>
      <div class="dinero-hoja__par">
        <${Campo} etiqueta="Día de cargo" name="srv-dia" value=${f.diaCargo} inputmode="numeric" autocomplete="off" placeholder="1 a 31" onInput=${texto('diaCargo')} error=${errorDe('dia')} />
        <${Campo} etiqueta="Importe estimado (€)" name="srv-importe" value=${f.importeEstimado} inputmode="decimal" autocomplete="off" onInput=${texto('importeEstimado')} error=${errorDe('importe')} />
      </div>
      <${Campo} etiqueta="Unidad de consumo" name="srv-unidad" value=${f.unidadConsumo} autocomplete="off" placeholder="kWh, m³, GB..." onInput=${texto('unidadConsumo')}
        ayuda="Solo si la factura trae consumo; sirve para el gráfico de consumo." />
      <div class="dinero-hoja__par">
        <${Campo} etiqueta=${f.periodicidad === 'mensual' ? 'Renovación (opcional)' : 'Mes de cargo (fecha de renovación)'} name="srv-renovacion" type="date" value=${f.renovacion} onInput=${texto('renovacion')}
          ayuda=${f.periodicidad === 'mensual' ? '' : 'Marca en qué mes se repite el cargo.'} />
        <${Campo} etiqueta="Permanencia hasta" name="srv-permanencia" type="date" value=${f.permanenciaHasta} onInput=${texto('permanenciaHasta')} />
      </div>
      ${categorias.length > 0 && html`<div class="campo"><span class="campo__etiqueta">Categoría de sus gastos</span>
        <div class="chips" role="group" aria-label="Categoría">
          ${categoriasDeGasto(categorias).map((c) => html`<${Chip} activo=${f.categoriaId === c.id} onClick=${() => poner('categoriaId')(f.categoriaId === c.id ? '' : c.id)}>${c.nombre}<//>`)}
        </div></div>`}
      <${Interruptor} etiqueta="Domiciliada (se cobra sola en el banco)" marcado=${f.domiciliada} onCambio=${poner('domiciliada')} />
      <${Interruptor} etiqueta="Activo" marcado=${f.activo} onCambio=${poner('activo')} />
      ${f.id && (borrando
        ? html`<${Boton} tipo="texto" icono="basura" class="dinero-peligro" onClick=${borrar}>Sí, eliminar${suyas.length ? ` con sus ${suyas.length} ${suyas.length === 1 ? 'factura' : 'facturas'}` : ''}<//>`
        : html`<${Boton} tipo="texto" icono="basura" class="dinero-peligro" onClick=${() => setBorrando(true)}>Eliminar servicio<//>`)}
    </div>
  <//>`;
}

/** Pestaña «Servicios»: lista y alta o edición de servicios y suscripciones. */
export function Servicios({ datos }) {
  const { servicios, facturas, categorias, fase } = datos;
  const hoyIso = hoyMadrid();
  const [edicion, setEdicion] = useState(null);
  const [abierta, setAbierta] = useState(false);
  const ordenados = useMemo(() => [...servicios].sort((a, b) => (b.activo !== false) - (a.activo !== false) || String(a.nombre).localeCompare(String(b.nombre), 'es')), [servicios]);
  const abrir = (s) => { setEdicion(s); setAbierta(true); };

  if (servicios.length === 0) {
    if (fase === 'cargando') return html`<${Cargando} filas=${4} etiqueta="Cargando los servicios" />`;
    if (fase === 'error') return html`<${ErrorEstado} texto="No hay conexión con el servidor y aún no hay nada guardado aquí. Comprueba la conexión." reintentar=${sincronizar} />`;
    return html`<${Vacio} titulo="Todavía no hay servicios"
      texto="Da de alta la luz, el agua, internet o una suscripción con su día de cargo, y la app te dirá cuándo toca pagar y si una factura sube más de lo normal."
      accion=${html`<${Boton} tipo="primario" icono="plus" onClick=${() => abrir(null)}>Añadir servicio<//>`} />
      <${HojaServicio} abierta=${abierta} servicio=${edicion} categorias=${categorias} facturas=${facturas} onCerrar=${() => setAbierta(false)} />`;
  }

  return html`
    <div class="dinero-acciones"><${Boton} tipo="primario" icono="plus" onClick=${() => abrir(null)}>Añadir servicio<//></div>
    <section class="bloque" aria-label="Servicios">
      <ul class="filas">
        ${ordenados.map((s) => html`<li><button type="button" class="fila fila--boton" onClick=${() => abrir(s)}>
          <span class="fila__principal"><span class="fila__titulo">${s.nombre}</span>
            <span class="dinero-meta">
              <span>${etiquetaDe(TIPOS_SERVICIO, s.tipo)}</span>
              ${s.periodicidad && html`<span>${etiquetaDe(PERIODICIDADES, s.periodicidad)}${typeof s.diaCargo === 'number' ? `, día ${s.diaCargo}` : ''}</span>`}
              ${s.domiciliada && html`<span>Domiciliada</span>`}
              ${s.permanenciaHasta && html`<span>Permanencia hasta ${fechaCorta(s.permanenciaHasta, hoyIso)}</span>`}
              ${s.activo === false && html`<span>Inactivo</span>`}
            </span></span>
          <span class="num">${typeof s.importeEstimado === 'number' ? euros(s.importeEstimado) : ''}</span>
        </button></li>`)}
      </ul>
    </section>
    <${HojaServicio} abierta=${abierta} servicio=${edicion} categorias=${categorias} facturas=${facturas} onCerrar=${() => setAbierta(false)} />`;
}
