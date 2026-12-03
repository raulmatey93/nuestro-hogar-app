import { useState, useEffect, useMemo } from './vendor/standalone.module.js';
import { crearSincronizador, filas } from './lib/replica.js';
import { llamar } from './api.js';
import * as db from './db.js';
import { crearParada } from './lib/parada.js';

// Persistencia: se guarda el estado completo en la clave 'estado', incluidos
// `_pendiente` y `_base` de las filas pendientes (son JSON y hacen falta tras recargar).
// Actor de las escrituras locales: clave 'actor' de IndexedDB (id del usuario; la fija la tarea de acceso).
const parada = crearParada();
const sinc = crearSincronizador(llamar, parada.persistir((s) => db.guardar('estado', s)), {
  leerToken: () => db.leer('token').catch(() => null),
  // Borra solo el token usado en la petición: si mientras tanto se inició sesión de nuevo, se conserva.
  alSinSesion: async (usado) => {
    if ((await db.leer('token').catch(() => null)) === usado) db.borrar('token').catch(() => {});
  },
});

let actor = 'local';
let temporizador = null;
let intervalo = 60000;
let iniciado = false;

function programar() {
  clearInterval(temporizador);
  temporizador = setInterval(() => { if (!document.hidden) sincronizar(); }, intervalo);
}

export async function iniciar() {
  if (iniciado) return;
  iniciado = true;
  sinc.cargar(await db.leer('estado').catch(() => null));
  actor = (await db.leer('actor').catch(() => null)) || 'local';
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
  addEventListener('online', () => sincronizar());
  programar();
  sincronizar();
}

export function fijarActor(id) { actor = id; db.guardar('actor', id).catch(() => {}); }

/** Id de la persona de este dispositivo, o null si todavía no ha entrado nadie ('local'). */
export function actorActual() { return actor === 'local' ? null : actor; }

/** Sondeo: 10000 en compra, 60000 en el resto. */
export function setIntervalo(ms) { intervalo = ms; if (iniciado) programar(); }

export function descartarRechazos() { sinc.descartarRechazos(); }

const sincronizarParable = parada.sincronizar(() => sinc.sincronizar());
export function sincronizar() { return sincronizarParable(); }

/** Para el sondeo y la réplica (sin más escrituras en IndexedDB) antes de cerrar sesión; no se reanuda. */
export async function detener() {
  clearInterval(temporizador);
  await parada.detener();
}

// Guardia de datos sensibles (§2): si un texto parece un número de tarjeta completo o un IBAN, no se guarda.
// La detección es NH.sensibles.detectar (core); sin ella no se bloquea nada.
let guardia = null;
const oyentesGuardia = new Set();

function textoSensible(v, prof = 0) {
  const detectar = globalThis.NH && globalThis.NH.sensibles && globalThis.NH.sensibles.detectar;
  if (!detectar || prof > 4 || v === null || v === undefined) return null;
  if (typeof v === 'string') return detectar(v);
  if (typeof v === 'object') {
    for (const x of Object.values(v)) {
      const t = textoSensible(x, prof + 1);
      if (t) return t;
    }
  }
  return null;
}

function bloqueado(campos) {
  const tipo = textoSensible(campos);
  if (!tipo) return false;
  guardia = { tipo };
  oyentesGuardia.forEach((f) => f());
  return true;
}

/** {tipo: 'tarjeta'|'iban'} si se acaba de bloquear un guardado; null si no. */
export function useGuardia() {
  const [, forzar] = useState(0);
  useEffect(() => {
    const f = () => forzar((n) => n + 1);
    oyentesGuardia.add(f);
    return () => oyentesGuardia.delete(f);
  }, []);
  return guardia;
}

export function descartarGuardia() { guardia = null; oyentesGuardia.forEach((f) => f()); }

/** Devuelve el id nuevo, o null si la guardia de datos sensibles lo ha bloqueado. */
export function insertar(tabla, campos) {
  if (bloqueado(campos)) return null;
  const id = globalThis.crypto.randomUUID();
  sinc.mutar(tabla, id, campos, 'upsert', actor);
  sincronizar();
  return id;
}

export function cambiar(tabla, id, campos) {
  if (bloqueado(campos)) return false;
  sinc.mutar(tabla, id, campos, 'upsert', actor);
  sincronizar();
}

export function eliminar(tabla, id) {
  sinc.mutar(tabla, id, {}, 'delete', actor);
  sincronizar();
}

/** Filas vivas de una tabla; solo se repinta si cambia la tabla en la réplica. */
export function useTabla(tabla) {
  const [lista, setLista] = useState(() => sinc.obtener().tablas[tabla]);
  useEffect(() => {
    const act = () => setLista(sinc.obtener().tablas[tabla]);
    act();
    return sinc.suscribir(act);
  }, [tabla]);
  return useMemo(() => filas({ tablas: { [tabla]: lista } }, tabla), [lista, tabla]);
}

/** {estado, ultima, pendientes, rechazos, sinGuardar} para EstadoSync y avisos. */
export function useEstadoSync() {
  const [, forzar] = useState(0);
  useEffect(() => {
    const quitar = sinc.suscribir(() => forzar((n) => n + 1));
    // Como useTabla: recoge lo que cambiara entre el primer pintado y la suscripción
    // (la primera sincronización puede acabar antes de que corra este efecto).
    forzar((n) => n + 1);
    return quitar;
  }, []);
  return sinc.info();
}
