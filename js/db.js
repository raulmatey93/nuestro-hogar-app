// Almacén clave-valor sobre IndexedDB (base 'nh', almacén 'kv'). Los valores deben ser JSON serializables.
let abierta = null;

function abrir() {
  if (!abierta) {
    abierta = new Promise((resolve, reject) => {
      const peticion = indexedDB.open('nh', 1);
      peticion.onupgradeneeded = () => peticion.result.createObjectStore('kv');
      peticion.onsuccess = () => {
        const db = peticion.result;
        // Si el navegador cierra la conexión o pide actualizar, se reabre en la siguiente operación.
        db.onclose = () => { abierta = null; };
        db.onversionchange = () => { db.close(); abierta = null; };
        resolve(db);
      };
      peticion.onerror = () => { abierta = null; reject(peticion.error); };
    });
  }
  return abierta;
}

async function operar(modo, fn, reintento = true) {
  try {
    const db = await abrir();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', modo);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(req.error || tx.error);
      tx.onabort = () => reject(tx.error || req.error);
    });
  } catch (e) {
    if (reintento && e && e.name === 'InvalidStateError') {
      abierta = null;
      return operar(modo, fn, false);
    }
    throw e;
  }
}

export const leer = (clave) => operar('readonly', (s) => s.get(clave));
export const guardar = (clave, valor) => operar('readwrite', (s) => s.put(valor, clave));
export const borrar = (clave) => operar('readwrite', (s) => s.delete(clave));
