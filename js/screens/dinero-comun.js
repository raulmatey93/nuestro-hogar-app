import { useMemo } from '../vendor/standalone.module.js';
import { useTabla, useEstadoSync } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { euros, numero } from '../lib/format.js';

export const TIPOS_SERVICIO = [
  ['luz', 'Luz'], ['agua', 'Agua'], ['gas', 'Gas'], ['internet', 'Internet'], ['telefono', 'Teléfono'],
  ['suscripcion', 'Suscripción'], ['seguro', 'Seguro'], ['otro', 'Otro'],
];
export const PERIODICIDADES = [
  ['mensual', 'Mensual'], ['bimestral', 'Bimestral'], ['trimestral', 'Trimestral'], ['semestral', 'Semestral'], ['anual', 'Anual'],
];

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const etiquetaDe = (lista, clave) => (lista.find((x) => x[0] === clave) || [clave, clave || ''])[1];

/** '2026-12' → 'diciembre de 2026' */
export const mesLargo = (mes) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
/** '2026-12' → 'dic' */
export const mesCorto = (mes) => MESES_CORTOS[Number(mes.slice(5, 7)) - 1];
export const mesConAnio = (mes) => `${mesCorto(mes)} ${mes.slice(2, 4)}`;
export const capitaliza = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Importe redondeado a euros enteros para ejes y etiquetas de barras. */
export const eurosEnteros = (n) => numero(Math.round(n));
export { euros };

/** '12,50' o '1.234,56' → 12.5; vacío o no válido → null. Siempre positivo: el signo lo decide el tipo de movimiento. */
export function leerImporte(texto) {
  const n = globalThis.NH.banco.parseImporte(String(texto === null || texto === undefined ? '' : texto));
  return n === null ? null : Math.abs(n);
}

/** Número en texto editable: 12.5 → '12,5'; null → ''. */
export const aTexto = (n) => (typeof n === 'number' && Number.isFinite(n) ? String(n).replace('.', ',') : '');

export const nombrePersona = (personas, id) => {
  const p = personas.find((x) => x.id === id);
  return p ? p.nombre : '';
};

export const listaJson = (v) => globalThis.NH.dinero.listaJson(v);

/** Todas las tablas del dinero, con el estado de la primera carga. */
export function useDatosDinero() {
  const movimientos = useTabla('Movimientos');
  const categorias = useTabla('Categorias');
  const servicios = useTabla('Servicios');
  const facturas = useTabla('Facturas');
  const personas = useTabla('Personas');
  const sync = useEstadoSync();
  const hayDatos = movimientos.length + categorias.length + servicios.length + facturas.length > 0;
  const fase = useMemo(() => faseCarga(hayDatos, sync), [hayDatos, sync.ultima, sync.estado]);
  return { movimientos, categorias, servicios, facturas, personas, sync, fase, hayDatos };
}

/** Categorías de gasto ordenadas por nombre. */
export const categoriasDeGasto = (categorias) => categorias.filter((c) => c.tipo !== 'ingreso')
  .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));

/** Estado de una factura en palabras. */
export const ETIQUETA_ESTADO = {
  pagada: 'Pagada', vencida: 'Vencida', cargada_sin_confirmar: 'Cargo realizado, sin confirmar', prevista: 'Prevista', pendiente: 'Sin fecha de cargo',
};
