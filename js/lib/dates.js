// Fechas en español para la interfaz. Puro: se prueba en Node.
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

export function saludo(hora) {
  if (hora >= 6 && hora < 14) return 'Buenos días';
  if (hora >= 14 && hora < 21) return 'Buenas tardes';
  return 'Buenas noches';
}

function partes(isoDate) {
  const [a, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return { a, m, d, dia: new Date(Date.UTC(a, m - 1, d)).getUTCDay() };
}

/** 'YYYY-MM-DD' → 'jueves 3 de diciembre' */
export function fechaLarga(isoDate) {
  const { m, d, dia } = partes(isoDate);
  return `${DIAS[dia]} ${d} de ${MESES[m - 1]}`;
}

/** 'YYYY-MM-DD' → '3 dic' (o '3 dic 2025' si es de otro año que `hoyIso`) */
export function fechaCorta(isoDate, hoyIso) {
  const { a, m, d } = partes(isoDate);
  const anio = hoyIso && Number(hoyIso.slice(0, 4)) !== a ? ` ${a}` : '';
  return `${d} ${MESES_CORTOS[m - 1]}${anio}`;
}

/** Fecha local de Madrid como 'YYYY-MM-DD'. */
export function hoyMadrid(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);
}

export function horaMadrid(ahora = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false }).format(ahora)) % 24;
}

/** Marca temporal ISO → 'ahora mismo', 'hace 5 min', 'hace 2 h', 'ayer', 'hace 3 días' o '3 dic'. */
export function relativo(isoDatetime, ahora = new Date()) {
  if (!isoDatetime) return '';
  const t = new Date(isoDatetime);
  const seg = Math.round((ahora - t) / 1000);
  if (seg < 60) return 'ahora mismo';
  const min = Math.floor(seg / 60);
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  // Menos de 24 horas es «hace N h» aunque cruce la medianoche; «ayer» y los días van por día de calendario.
  if (h < 24) return `hace ${h} h`;
  const hoy = hoyMadrid(ahora);
  const dia = hoyMadrid(t);
  const dias = Math.round((Date.parse(hoy) - Date.parse(dia)) / 86400000);
  if (dias === 1) return 'ayer';
  if (dias < 7) return `hace ${dias} días`;
  return fechaCorta(dia, hoy);
}
