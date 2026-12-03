// Acceso, ubicación y apariencia: lógica sin interfaz. Se prueba en Node.
// aplicarModo, al final, toca el documento, pero solo cuando se la llama.

/** Nombre propuesto para el dispositivo, solo a partir del user agent (nunca el de una persona). */
export function nombreDispositivo(ua = '', puntosTactiles = 0) {
  const s = String(ua || '');
  if (/iPhone|iPod/i.test(s)) return 'iPhone';
  if (/iPad/i.test(s)) return 'iPad';
  if (/Android/i.test(s)) return 'Android';
  if (/Windows/i.test(s)) return 'Ordenador con Windows';
  // iPadOS pide la web de escritorio y se anuncia como Mac, pero con pantalla táctil.
  if (/Macintosh|Mac OS X/i.test(s)) return puntosTactiles > 1 ? 'iPad' : 'Mac';
  return 'Ordenador';
}

const ERRORES = {
  codigo_invalido: 'El código no es correcto. Revísalo o pide uno nuevo.',
  codigo_caducado: 'El código ha caducado. Pide uno nuevo.',
  demasiados_intentos: 'Has fallado demasiadas veces. Pide un código nuevo.',
  sin_conexion: 'No hay conexión con el servidor. Comprueba tu conexión y vuelve a intentarlo.',
  lento: 'El servidor está tardando en responder. Espera un momento y vuelve a intentarlo.',
  no_autorizado: 'Tu sesión ya no es válida. Vuelve a entrar con tu correo.',
  no_encontrado: 'Ese dispositivo ya no existe. La lista se ha actualizado.',
  respuesta_invalida: 'El servidor ha respondido algo que no entendemos. Inténtalo de nuevo en un momento.',
  datos_invalidos: 'Revisa los datos e inténtalo de nuevo.',
};
const ERROR_GENERICO = 'Algo ha fallado. Inténtalo de nuevo y, si sigue igual, avisa a quien administra la app.';

/** Mensaje en español, con el siguiente paso, para un error de la API (o cualquier error). */
export function mensajeError(err) {
  const code = err && err.code;
  return (code && Object.prototype.hasOwnProperty.call(ERRORES, code) && ERRORES[code]) || ERROR_GENERICO;
}

export const emailValido = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());

// El paso del código se recuerda 10 minutos en sessionStorage: si iOS descarga la app mientras se busca el
// código en el correo, al volver no hay que pedir otro (invalida el anterior y gasta del tope de 5 por hora).
const CLAVE_PASO = 'nh-acceso';
export const VIGENCIA_PASO_MS = 10 * 60 * 1000;

/** Recuerda que se está en el paso del código para este correo. `almacen` puede ser null (sin sessionStorage). */
export function guardarPaso(almacen, email, ahora = Date.now()) {
  try { if (almacen) almacen.setItem(CLAVE_PASO, JSON.stringify({ paso: 'codigo', email: String(email), t: ahora })); } catch { /* sin almacenamiento: no pasa nada */ }
}

/** Correo del paso del código recordado, o null si no hay o ya pasaron 10 minutos. */
export function leerPaso(almacen, ahora = Date.now()) {
  try {
    const v = almacen && JSON.parse(almacen.getItem(CLAVE_PASO) || 'null');
    if (v && v.paso === 'codigo' && typeof v.email === 'string' && v.email && Number.isFinite(v.t)
      && ahora - v.t >= 0 && ahora - v.t < VIGENCIA_PASO_MS) return v.email;
  } catch { /* valor roto: se ignora */ }
  return null;
}

export function olvidarPaso(almacen) {
  try { if (almacen) almacen.removeItem(CLAVE_PASO); } catch { /* nada */ }
}

/** Quita lo que no sea cifra (espacios al pegar) y corta en 6. */
export const limpiarCodigo = (s) => String(s || '').replace(/\D/g, '').slice(0, 6);
export const codigoValido = (s) => /^\d{6}$/.test(String(s || ''));

/** Redondea a 2 decimales (cerca de 1 km). Devuelve null si no son coordenadas válidas. */
export function redondearUbicacion(lat, lon) {
  const a = Number(lat);
  const o = Number(lon);
  if (lat === null || lon === null || lat === '' || lon === '' || !Number.isFinite(a) || !Number.isFinite(o)) return null;
  if (Math.abs(a) > 90 || Math.abs(o) > 180) return null;
  const r = (n) => Math.round(n * 100) / 100 + 0; // «+ 0» evita -0
  return { lat: r(a), lon: r(o) };
}

/** Código de GeolocationPositionError (1, 2, 3) → mensaje en español. */
export function mensajeGeolocalizacion(codigo) {
  if (codigo === 1) return 'No has dado permiso para ver la ubicación. Actívalo en los ajustes del navegador o del móvil y vuelve a intentarlo.';
  if (codigo === 3) return 'La ubicación tarda demasiado en responder. Comprueba la señal y vuelve a intentarlo.';
  return 'Este dispositivo no puede darnos su ubicación. Prueba desde el móvil o con la ubicación activada.';
}

/** Dispositivos: el actual primero y luego del uso más reciente al más antiguo. */
export function ordenarDispositivos(lista) {
  return [...lista].sort((x, y) => (y.actual === true) - (x.actual === true)
    || String(y.ultimoUso || '').localeCompare(String(x.ultimoUso || '')));
}

/** Cambios rechazados por el servidor → texto del aviso. */
export function textoRechazos(rechazos) {
  const n = rechazos.length;
  if (n === 1) return 'Un cambio no se ha guardado: el servidor lo ha rechazado. Revisa la pantalla y repítelo si hace falta.';
  return `${n} cambios no se han guardado: el servidor los ha rechazado. Revisa la pantalla y repítelos si hace falta.`;
}

// --- Apariencia: 'auto' | 'claro' | 'oscuro' ---
export const MODOS = ['auto', 'claro', 'oscuro'];
const ATRIBUTO = { claro: 'light', oscuro: 'dark' }; // lo que espera tokens.css en data-mode
// Los mismos colores que el <meta name="theme-color"> de index.html (papel claro y oscuro).
const COLOR_TEMA = { claro: '#f7f1df', oscuro: '#110f09' };

export const esModo = (m) => MODOS.includes(m);

/** Modo efectivo ('claro' | 'oscuro'): el elegido, o el del sistema si es automático. */
export const resolverModo = (modo, sistemaOscuro) => (modo === 'claro' || modo === 'oscuro' ? modo : sistemaOscuro ? 'oscuro' : 'claro');

/** Color de la barra del navegador para un modo ('claro' | 'oscuro'). */
export const colorTema = (modo) => COLOR_TEMA[modo] || null;

let consulta = null; // matchMedia del sistema, solo con oyente mientras el modo es automático
let oyente = null;

function pintar(efectivo) {
  document.documentElement.dataset.mode = ATRIBUTO[efectivo];
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', COLOR_TEMA[efectivo]));
}

/**
 * Aplica el modo: data-mode siempre es light o dark (tokens.css solo tiene esos dos). En automático
 * se resuelve con el sistema y un único oyente lo sigue en vivo; claro y oscuro lo quitan.
 * Los theme-color siguen al modo efectivo. Deja copia en localStorage para el script de index.html.
 */
export function aplicarModo(modo) {
  const m = esModo(modo) ? modo : 'auto';
  if (consulta && oyente) consulta.removeEventListener('change', oyente);
  oyente = null;
  consulta = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  pintar(resolverModo(m, !!(consulta && consulta.matches)));
  if (m === 'auto' && consulta) {
    oyente = () => pintar(resolverModo('auto', consulta.matches));
    consulta.addEventListener('change', oyente);
  }
  try {
    if (ATRIBUTO[m]) localStorage.setItem('nh-modo', ATRIBUTO[m]); else localStorage.removeItem('nh-modo');
  } catch { /* sin almacenamiento: se aplica igualmente en esta visita */ }
}
