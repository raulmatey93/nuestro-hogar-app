// Datos de la agenda: los eventos viven en Google Calendar, no en la hoja. Este módulo guarda el último
// listado en el dispositivo (para verlo sin conexión), lo refresca sin bloquear y lo comparten la pantalla
// de Agenda y la tarjeta de Hoy. Mientras no responda Calendar se sigue viendo lo guardado, avisando de su antigüedad.
import { useEffect, useState } from '../vendor/standalone.module.js';
import { llamar } from '../api.js';
import { leer, guardar, borrar } from '../db.js';

const CLAVE = 'agenda:listado';
const REFRESCO_MS = 2 * 60000;
const oyentes = new Set();
const agenda = () => globalThis.NH.agenda;

let estado = {
  eventos: [], ocupados: [], ventana: null, guardadoEn: null,
  cacheLeida: false, refrescando: false, error: null, ultimoRefresco: 0,
};
let lecturaCache = null;
let vuelo = null;
let vueloClave = '';

function poner(cambios) {
  estado = { ...estado, ...cambios };
  oyentes.forEach((f) => f());
}

function leerCache() {
  if (!lecturaCache) {
    lecturaCache = leer(CLAVE).then((c) => {
      const valido = c && Array.isArray(c.eventos) && c.ventana;
      poner(valido
        ? { eventos: c.eventos, ocupados: c.ocupados || [], ventana: c.ventana, guardadoEn: c.guardadoEn || null, cacheLeida: true }
        : { cacheLeida: true });
    }).catch(() => poner({ cacheLeida: true }));
  }
  return lecturaCache;
}

function persistir() {
  const { eventos, ocupados, ventana, guardadoEn } = estado;
  if (ventana) guardar(CLAVE, { eventos, ocupados, ventana, guardadoEn }).catch(() => {});
}

export const cubre = (ventana, rango) => !!ventana && ventana.desde <= rango.desde && rango.hasta <= ventana.hasta;

/** Pide a Calendar la ventana que cubre el rango (o ese rango exacto) y la guarda. Peticiones iguales a la vez comparten una sola. */
export function refrescar(rango, exacta = false) {
  const ventana = exacta ? { desde: rango.desde, hasta: rango.hasta } : agenda().ventana(rango.desde, rango.hasta);
  const clave = ventana.desde + '/' + ventana.hasta;
  if (vuelo && vueloClave === clave) return vuelo;
  vueloClave = clave;
  poner({ refrescando: true });
  vuelo = llamar('agenda.listar', ventana).then((r) => {
    poner({
      eventos: r.eventos || [], ocupados: r.ocupados || [], ventana: { desde: r.desde, hasta: r.hasta },
      guardadoEn: r.generado || new Date().toISOString(), error: null, refrescando: false, ultimoRefresco: Date.now(),
    });
    persistir();
  }).catch((error) => {
    poner({ error, refrescando: false });
  }).finally(() => { vuelo = null; vueloClave = ''; });
  return vuelo;
}

/**
 * Estado compartido de la agenda para el rango visible. Lee lo guardado al montar y refresca si hace falta.
 * Devuelve { eventos, ocupados, listo, cargando, error, guardadoEn, antiguo, reintentar }.
 *  - listo: lo que hay cubre el rango (aunque sea de un listado anterior).
 *  - antiguo: se está mostrando lo guardado porque no se ha podido actualizar.
 */
export function useAgenda(rango) {
  const [, avisar] = useState(0);
  useEffect(() => {
    const f = () => avisar((n) => n + 1);
    oyentes.add(f);
    let vivo = true;
    leerCache().then(() => {
      if (!vivo) return;
      if (!cubre(estado.ventana, rango) || Date.now() - estado.ultimoRefresco > REFRESCO_MS) refrescar(rango);
    });
    return () => { vivo = false; oyentes.delete(f); };
  }, [rango.desde, rango.hasta]);

  const listo = cubre(estado.ventana, rango);
  return {
    eventos: estado.eventos, ocupados: estado.ocupados, listo,
    cargando: !estado.cacheLeida || (!listo && estado.refrescando),
    refrescando: estado.refrescando,
    error: estado.error, guardadoEn: estado.guardadoEn,
    antiguo: !!estado.error && listo,
    reintentar: () => refrescar(rango),
  };
}

function ordenar(lista) {
  return lista.slice().sort((a, b) => (a.todoElDia !== b.todoElDia ? (a.todoElDia ? -1 : 1) : (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0)));
}

function mezclar(evento) {
  const resto = estado.eventos.filter((e) => e.id !== evento.id);
  poner({ eventos: ordenar([...resto, evento]) });
  persistir();
}

/** Crea o cambia un evento. Devuelve { evento, conflictos }. Lanza ErrorApi si Calendar no responde. */
export async function guardarEvento(evento) {
  const r = evento.id
    ? await llamar('agenda.cambiar', { id: evento.id, evento })
    : await llamar('agenda.crear', { evento });
  mezclar(r.evento);
  // En segundo plano: recoge lo ocupado y cualquier cambio de otras personas.
  if (estado.ventana) refrescar(estado.ventana, true).catch(() => {});
  return r;
}

export async function borrarEvento(id) {
  await llamar('agenda.borrar', { id });
  poner({ eventos: estado.eventos.filter((e) => e.id !== id) });
  persistir();
}

/** Olvida el listado guardado (al cerrar sesión: contiene citas privadas). */
export function olvidarAgenda() {
  estado = { ...estado, eventos: [], ocupados: [], ventana: null, guardadoEn: null, error: null, ultimoRefresco: 0 };
  oyentes.forEach((f) => f());
  return borrar(CLAVE).catch(() => {});
}
