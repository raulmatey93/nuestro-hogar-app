// Rutas por hash: #/hoy, #/compra, #/compra/preparar?x=1 …
// No valida rutas: la app (main.js) decide qué pinta ante una ruta desconocida.
import { useEffect, useState } from './vendor/standalone.module.js';

export const RUTA_INICIAL = '/hoy';

export function leerRuta() {
  const crudo = location.hash.replace(/^#/, '');
  const i = crudo.indexOf('?');
  let ruta = i === -1 ? crudo : crudo.slice(0, i);
  const qs = i === -1 ? '' : crudo.slice(i + 1);
  if (ruta === '' || ruta === '/') ruta = RUTA_INICIAL;
  return { ruta, partes: ruta.split('/').filter(Boolean), query: new URLSearchParams(qs) };
}

export function useRuta() {
  const [r, setR] = useState(leerRuta);
  useEffect(() => {
    const cambio = () => setR(leerRuta());
    addEventListener('hashchange', cambio);
    return () => removeEventListener('hashchange', cambio);
  }, []);
  return r;
}

export function navegar(ruta, { reemplazar = false } = {}) {
  if (reemplazar) {
    history.replaceState(null, '', '#' + ruta);
    dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = ruta;
  }
}
