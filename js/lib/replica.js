// Réplica local, cola de mutaciones (outbox) y controlador de sincronización.
// Puro: sin DOM ni IndexedDB. Todo el estado es JSON serializable.
//
// Las filas con cambios sin confirmar llevan `_pendiente: true` y `_base`
// (la versión del servidor sobre la que se aplicó el cambio, o null si la
// fila era nueva). Ambos campos se PERSISTEN: `_base` permite revertir un
// cambio rechazado y reaplicar la cola sobre lo que llegue del servidor.

export function crearEstado() {
  return { tablas: {}, since: null, cola: [] };
}

const defUuid = () => globalThis.crypto.randomUUID();

// Campos que gestiona el servidor (10-schema.js SERVER_FIELDS): checkFields rechaza la mutación si llegan.
const CAMPOS_SERVIDOR = ['id', 'creado', 'actualizado', 'por', 'borrado'];

export function nuevaMutacion(tabla, rowId, campos = {}, op = 'upsert', uuid = defUuid) {
  const fields = {};
  for (const k of Object.keys(campos || {})) {
    if (!CAMPOS_SERVIDOR.includes(k) && !k.startsWith('_')) fields[k] = campos[k];
  }
  return { id: uuid(), table: tabla, rowId, op, fields: op === 'delete' ? {} : fields };
}

function limpia(fila) {
  if (!fila) return null;
  const { _pendiente, _base, ...resto } = fila;
  return resto;
}

// Aplica una mutación sobre la lista de filas de una tabla (inmutable).
// `base` es la versión del servidor; si la fila ya era pendiente se conserva la suya.
function aplicarEnTabla(filasTabla, m, actorId, ahoraIso) {
  const i = filasTabla.findIndex((f) => f.id === m.rowId);
  const previa = i >= 0 ? filasTabla[i] : null;
  const base = previa && previa._pendiente ? previa._base : limpia(previa);
  const nueva = {
    ...(previa ? limpia(previa) : { creado: ahoraIso }),
    ...m.fields,
    id: m.rowId,
    actualizado: ahoraIso,
    por: actorId,
    borrado: m.op === 'delete',
    _pendiente: true,
    _base: base || null,
  };
  const copia = filasTabla.slice();
  if (i >= 0) copia[i] = nueva; else copia.push(nueva);
  return copia;
}

export function aplicarLocal(estado, mutacion, actorId, ahoraIso) {
  const tabla = estado.tablas[mutacion.table] || [];
  return {
    ...estado,
    tablas: { ...estado.tablas, [mutacion.table]: aplicarEnTabla(tabla, mutacion, actorId, ahoraIso) },
    cola: [...estado.cola, mutacion],
  };
}

export function filas(estado, tabla) {
  return (estado.tablas[tabla] || []).filter((f) => !f.borrado);
}

export function fusionarServidor(estado, respuesta) {
  const { applied = [], rejected = [], changes = {}, serverTime } = respuesta;
  const quitar = new Set([...applied, ...rejected.map((r) => r.id)]);
  const cola = estado.cola.filter((m) => !quitar.has(m.id));

  // 1) Volver a la versión del servidor: las filas pendientes recuperan su _base.
  const metas = {}; // `${tabla}/${id}` -> {actualizado, por} locales
  const tablas = {};
  for (const [nombre, lista] of Object.entries(estado.tablas)) {
    if (!lista.some((f) => f._pendiente)) { tablas[nombre] = lista; continue; }
    const out = [];
    for (const f of lista) {
      if (!f._pendiente) { out.push(f); continue; }
      metas[`${nombre}/${f.id}`] = { actualizado: f.actualizado, por: f.por, creado: f.creado };
      if (f._base) out.push(f._base);
    }
    tablas[nombre] = out;
  }

  // 2) Cambios del servidor: instantánea completa si since era null, mezcla por id si no.
  const instantanea = estado.since === null;
  for (const [nombre, nuevas] of Object.entries(changes)) {
    let lista = instantanea ? [] : (tablas[nombre] || []);
    const porId = new Map(lista.map((f) => [f.id, f]));
    for (const f of nuevas) porId.set(f.id, f);
    lista = [...porId.values()].filter((f) => !f.borrado);
    tablas[nombre] = lista;
  }

  // 3) Reaplicar encima la cola restante.
  let nuevo = { tablas, since: serverTime || estado.since, cola };
  const rehecho = { ...nuevo, cola: [] };
  for (const m of cola) {
    const meta = metas[`${m.table}/${m.rowId}`] || { actualizado: serverTime, por: null };
    const tabla = rehecho.tablas[m.table] || [];
    rehecho.tablas = { ...rehecho.tablas, [m.table]: aplicarEnTabla(tabla, m, meta.por, meta.actualizado) };
  }
  nuevo = { ...rehecho, cola };
  return { estado: nuevo, rechazadas: rejected };
}

const MAX_ENVIO = 100; // la ventana de idempotencia del servidor es de 150 ids
const MAX_RECHAZOS = 20;

// La primera descarga lee todas las hojas y el servidor puede esperar hasta 20 s al candado (NH_LOCK_WAIT_MS):
// con el tope general de 8 s, una app recién instalada no terminaba nunca su primera sincronización.
export const TIEMPO_SYNC_MS = 60000;

/**
 * Controlador de sincronización. `llamar(accion, payload)` y `persistir(estado)` se inyectan.
 * opciones: {uuid, ahora, leerToken, alSinSesion(tokenUsado)}
 * Si se pasa `leerToken`, no se sincroniza sin token (estado sin_sesion, sin petición).
 */
export function crearSincronizador(llamar, persistir, opciones = {}) {
  const uuid = opciones.uuid || defUuid;
  const ahora = opciones.ahora || (() => new Date().toISOString());
  let estado = crearEstado();
  let ultima = null;
  let estadoSync = 'ok';
  let rechazos = [];
  let sinGuardar = false;
  let enCurso = null;
  let otraVuelta = false;
  let cadena = Promise.resolve();
  const metas = new Map(); // id de mutación -> {actor, ts} de las hechas en esta sesión
  const oyentes = new Set();

  const avisar = () => oyentes.forEach((f) => f());
  // Guardados en serie para que el último estado sea el que queda escrito.
  const guardar = () => {
    cadena = cadena.then(async () => {
      try {
        await persistir({ ...estado, ultima });
        sinGuardar = false;
      } catch {
        sinGuardar = true;
      }
      avisar();
    });
    return cadena;
  };

  async function una() {
    let token;
    if (opciones.leerToken) {
      token = await opciones.leerToken();
      if (!token) { estadoSync = 'sin_sesion'; return false; }
    }
    estadoSync = 'sincronizando';
    avisar();
    const enviadas = estado.cola.slice(0, MAX_ENVIO);
    try {
      const r = await llamar('sync', { since: estado.since, mutations: enviadas }, { tiempoMaxMs: TIEMPO_SYNC_MS });
      const antes = estado.cola.length;
      const res = fusionarServidor(estado, r);
      estado = res.estado;
      for (const id of [...r.applied, ...res.rechazadas.map((x) => x.id)]) metas.delete(id);
      for (const x of res.rechazadas) {
        const m = enviadas.find((e) => e.id === x.id);
        rechazos.push({ id: x.id, tabla: m && m.table, rowId: m && m.rowId, reason: x.reason, detail: x.detail });
      }
      rechazos = rechazos.slice(-MAX_RECHAZOS);
      ultima = ahora();
      estadoSync = 'ok';
      return estado.cola.length < antes; // hubo progreso
    } catch (e) {
      if (e && e.red) estadoSync = 'sin_conexion';
      else if (e && e.code === 'no_autorizado') {
        estadoSync = 'sin_sesion';
        if (opciones.alSinSesion) opciones.alSinSesion(token);
      } else estadoSync = 'error';
      return false;
    }
  }

  async function bucle() {
    for (;;) {
      otraVuelta = false;
      const progreso = await una();
      await guardar();
      avisar();
      if (estadoSync !== 'ok') return;
      if (!(otraVuelta || (progreso && estado.cola.length > 0))) return;
    }
  }

  return {
    cargar(guardado) {
      const enMemoria = estado.cola;
      if (!guardado && !enMemoria.length) return;
      const { ultima: u = null, ...resto } = guardado || {};
      estado = { ...crearEstado(), ...resto };
      if (guardado) ultima = u;
      const ids = new Set(estado.cola.map((m) => m.id));
      for (const m of enMemoria) {
        if (ids.has(m.id)) continue;
        const meta = metas.get(m.id) || { actor: 'local', ts: ahora() };
        estado = aplicarLocal(estado, m, meta.actor, meta.ts);
      }
      if (enMemoria.length) guardar();
      avisar();
    },
    obtener: () => estado,
    info: () => ({ estado: estadoSync, ultima, pendientes: estado.cola.length, rechazos, sinGuardar }),
    descartarRechazos() { rechazos = []; avisar(); },
    suscribir(f) { oyentes.add(f); return () => oyentes.delete(f); },
    /** Aplica en local y guarda; devuelve la mutación. */
    mutar(tabla, rowId, campos, op, actorId) {
      const m = nuevaMutacion(tabla, rowId, campos, op, uuid);
      const ts = ahora();
      metas.set(m.id, { actor: actorId, ts });
      estado = aplicarLocal(estado, m, actorId, ts);
      guardar();
      avisar();
      return m;
    },
    sincronizar() {
      if (enCurso) { otraVuelta = true; return enCurso; }
      enCurso = Promise.resolve().then(bucle).finally(() => { enCurso = null; });
      return enCurso;
    },
  };
}
