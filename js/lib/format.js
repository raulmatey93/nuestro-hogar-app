// Formato de cifras en español. Puro: se prueba en Node.
const ESPACIO_FINO = ' '; // espacio fino no separable entre cifra y unidad

const fmt2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtN = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

// null, undefined, '' y lo que no es número no se pintan (nunca «0,00 €» inventado).
const vacio = (n) => n === null || n === undefined || (typeof n === 'string' && n.trim() === '') || Number.isNaN(Number(n));

export function euros(n) {
  if (vacio(n)) return '';
  const redondeado = Math.round(Number(n) * 100) / 100;
  return fmt2.format(redondeado === 0 ? 0 : redondeado).replace('-', '−') + ESPACIO_FINO + '€';
}

export function numero(n) {
  if (vacio(n)) return '';
  return fmtN.format(Number(n));
}

export function cantidad(n, unidad) {
  const cifra = numero(n);
  if (!cifra) return '';
  return unidad ? cifra + ESPACIO_FINO + unidad : cifra;
}
