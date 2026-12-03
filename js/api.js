import { config } from './config.js';
import { leer } from './db.js';

export class ErrorApi extends Error {
  constructor(code, message, red = false) {
    super(message || code);
    this.name = 'ErrorApi';
    this.code = code;
    this.red = red;
  }
}

// Una conexión colgada (ascensor, wifi de portal) no puede dejar esperando para siempre, por ejemplo al cerrar sesión.
export const TIEMPO_MAX_MS = 8000;

/**
 * POST {action, token, payload}. Devuelve `data` o lanza ErrorApi (sin_conexion sin red; lento si pasan 8 s).
 * `opciones.tiempoMaxMs` alarga la espera en tareas largas pedidas a propósito (importar tickets).
 */
export async function llamar(accion, payload = {}, opciones = {}) {
  const token = (await leer('token').catch(() => null)) || null;
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), opciones.tiempoMaxMs || TIEMPO_MAX_MS);
  try {
    return await pedir(accion, payload, token, control.signal);
  } finally {
    clearTimeout(reloj);
  }
}

// Cortado por el tope de espera con el dispositivo conectado: el servidor tarda, no falta la red (red = false:
// las pantallas no dicen «Sin conexión» y muestran este mensaje; la sincronización lo reintenta igual).
function sinRespuesta(signal) {
  if (signal.aborted && globalThis.navigator?.onLine !== false) {
    return new ErrorApi('lento', 'El servidor está tardando en responder. Inténtalo de nuevo en un momento.', false);
  }
  return new ErrorApi('sin_conexion', 'Sin conexión', true);
}

async function pedir(accion, payload, token, signal) {
  let resp;
  try {
    resp = await fetch(config.apiUrl, {
      signal,
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: accion, token, payload }),
    });
  } catch {
    throw sinRespuesta(signal);
  }
  if (!resp.ok) throw new ErrorApi('sin_conexion', `Respuesta HTTP ${resp.status}`, true);
  let cuerpo;
  try {
    cuerpo = await resp.json();
  } catch {
    if (signal.aborted) throw sinRespuesta(signal);
    throw new ErrorApi('respuesta_invalida', 'El servidor devolvió una respuesta ilegible', false);
  }
  if (!cuerpo || cuerpo.ok !== true) {
    const e = (cuerpo && cuerpo.error) || {};
    throw new ErrorApi(e.code || 'error', e.message || 'Error del servidor', false);
  }
  return cuerpo.data;
}
