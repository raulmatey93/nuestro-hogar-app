import { html, useEffect, useState } from '../vendor/standalone.module.js';
import { Cabecera } from '../ui/shell.js';
import { Boton } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { Franja, horaDecimal } from '../ui/franja.js';
import { llamar } from '../api.js';
import * as db from '../db.js';
import { useTabla, useEstadoSync, insertar, sincronizar } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { saludo, fechaLarga, hoyMadrid, relativo } from '../lib/dates.js';
import { euros, cantidad } from '../lib/format.js';
import { navegar } from '../router.js';

const REFRESCO_CLIMA = 30 * 60 * 1000;
const MAX_NOMBRES = 4;

// Orto y ocaso aproximados en la Península (hora oficial), solo para elegir sol o luna en el icono.
const LUZ = [[8.5, 18], [8, 18.75], [7.5, 19.5], [7.5, 20.75], [7, 21.25], [6.75, 21.5],
  [7, 21.5], [7.5, 21], [8, 20.25], [8, 19.25], [7.75, 18], [8.25, 17.75]];

function iconoTiempo(codigo, ahora) {
  if (codigo === null || codigo === undefined) return 'nube';
  const [sale, pone] = LUZ[Number(hoyMadrid(ahora).slice(5, 7)) - 1];
  const h = horaDecimal(ahora);
  const noche = h < sale || h >= pone;
  if (codigo <= 1) return noche ? 'luna' : 'sol';
  if (codigo === 2) return noche ? 'luna' : 'nube-sol';
  if (codigo === 3) return 'nube';
  if (codigo === 45 || codigo === 48) return 'niebla';
  if (codigo >= 51 && codigo <= 57) return 'llovizna';
  if ((codigo >= 61 && codigo <= 67) || (codigo >= 80 && codigo <= 82)) return 'lluvia';
  if ((codigo >= 71 && codigo <= 77) || codigo === 85 || codigo === 86) return 'nieve';
  if (codigo >= 95) return 'tormenta';
  return 'nube';
}

const capitaliza = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function useAhora() {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 60000);
    return () => clearInterval(t);
  }, []);
  return ahora;
}

/** clima.hoy con la última previsión del día guardada en el dispositivo (sirve sin conexión). */
function useClima(hoyIso, ahora) {
  const [s, setS] = useState({ datos: null, error: null, cargando: true });

  const cargar = async () => {
    setS((p) => ({ ...p, cargando: true }));
    try {
      const datos = await llamar('clima.hoy');
      setS({ datos, error: null, cargando: false });
      db.guardar('clima', datos).catch(() => {});
    } catch (error) {
      setS((p) => ({ datos: p.datos, error, cargando: false }));
    }
  };

  useEffect(() => {
    let vivo = true;
    db.leer('clima').catch(() => null).then((guardado) => {
      const deHoy = guardado && guardado.actualizado && hoyMadrid(new Date(guardado.actualizado)) === hoyIso;
      if (vivo && deHoy) setS((p) => (p.datos ? p : { ...p, datos: guardado }));
    });
    cargar();
    const alVolver = () => cargar();
    const alMirar = () => {
      if (document.hidden) return;
      setS((p) => {
        const viejo = !p.datos || Date.now() - Date.parse(p.datos.actualizado) > REFRESCO_CLIMA;
        if (viejo && !p.cargando) cargar();
        return p;
      });
    };
    addEventListener('online', alVolver);
    document.addEventListener('visibilitychange', alMirar);
    return () => {
      vivo = false;
      removeEventListener('online', alVolver);
      document.removeEventListener('visibilitychange', alMirar);
    };
  }, [hoyIso]);

  // Con la pestaña siempre visible no hay más eventos: el tic de `ahora` vuelve a pedir el tiempo pasado el refresco.
  useEffect(() => {
    if (document.hidden || s.cargando) return;
    if (!s.datos || ahora.getTime() - Date.parse(s.datos.actualizado) > REFRESCO_CLIMA) cargar();
  }, [ahora]);

  // Una previsión de otro día (por ejemplo, la de ayer sin conexión a medianoche) no se muestra como si fuera de hoy.
  const datos = s.datos && hoyMadrid(new Date(s.datos.actualizado)) === hoyIso ? s.datos : null;
  return { ...s, datos, reintentar: cargar };
}

function Tiempo({ clima, ahora }) {
  const { datos, error, cargando, reintentar } = clima;
  if (!datos) {
    if (cargando) return html`<${Cargando} filas=${2} etiqueta="Cargando el tiempo" />`;
    if (error && error.code === 'clima_sin_ubicacion') {
      return html`<${Vacio} titulo="Falta la ubicación de casa" texto=${error.message}
        accion=${html`<a class="btn" href="#/ajustes">Ir a Ajustes</a>`} />`;
    }
    if (error && error.red) {
      return html`<${ErrorEstado} titulo="Sin conexión" texto="El tiempo aparecerá cuando vuelva la conexión." reintentar=${reintentar} />`;
    }
    return html`<${ErrorEstado} titulo="No se ha podido cargar el tiempo" texto=${error && error.message} reintentar=${reintentar} />`;
  }

  const { actual = {}, hoy = {} } = datos;
  const temp = num(actual.temp);
  const nota = error
    ? `${error.red ? 'Sin conexión' : 'No se ha podido actualizar'}: previsión de ${relativo(datos.actualizado, ahora)}.`
    : datos.obsoleto ? `El servicio del tiempo no responde: previsión de ${relativo(datos.actualizado, ahora)}.`
      : ahora.getTime() - Date.parse(datos.actualizado) > REFRESCO_CLIMA ? `Previsión de ${relativo(datos.actualizado, ahora)}.` : null;
  const datosDia = [
    ['máx.', num(hoy.max) === null ? null : `${Math.round(hoy.max)}°`],
    ['mín.', num(hoy.min) === null ? null : `${Math.round(hoy.min)}°`],
    ['lluvia', num(hoy.lluviaMax) === null ? null : `${hoy.lluviaMax} %`],
  ].filter(([, v]) => v !== null);

  return html`<div class="tiempo">
    <div class="tiempo__ahora">
      <span class="tiempo__icono"><${Icono} nombre=${iconoTiempo(actual.codigo, ahora)} tam=${36} /></span>
      ${temp !== null && html`<p class="tiempo__temp num">${Math.round(temp)}°</p>`}
      <div class="tiempo__textos">
        ${actual.texto && html`<p class="tiempo__texto">${actual.texto}</p>`}
        ${datos.ubicacion && html`<p class="tenue pequeno">${datos.ubicacion}</p>`}
      </div>
    </div>
    ${datosDia.length > 0 && html`<dl class="tiempo__datos num">
      ${datosDia.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}
    </dl>`}
    ${nota && html`<p class="tiempo__nota" role="status"><${Icono} nombre=${error && error.red ? 'sin-conexion' : 'reloj'} tam=${16} />${nota}</p>`}
  </div>`;
}

function Compra({ lista, productos }) {
  const porId = new Map(productos.map((p) => [p.id, p]));
  const items = lista
    .map((i) => ({ ...i, nombre: (porId.get(i.productoId) || {}).nombre || 'Producto sin nombre' }))
    .sort((a, b) => (Number(!!b.urgente) - Number(!!a.urgente)) || a.nombre.localeCompare(b.nombre, 'es'));
  const urgentes = items.filter((i) => i.urgente).length;
  const est = globalThis.NH.shopping.estimate(lista, productos);
  const coste = est.conPrecio > 0
    ? `Unos ${euros(est.total)}${est.sinPrecio ? `; ${plural(est.sinPrecio, 'producto', 'productos')} sin precio` : ''}.`
    : 'Aún sin precios: se aprenden al ir comprando.';
  const resto = items.length - MAX_NOMBRES;
  // «1» a secas no dice nada: la cantidad solo se muestra con unidad o si no es 1.
  const meta = (i) => (i.unidad || (num(i.cantidad) !== null && i.cantidad !== 1) ? cantidad(i.cantidad, i.unidad) : null);

  return html`<section class="bloque" aria-labelledby="hoy-compra">
    <div class="bloque__cabecera">
      <h2 id="hoy-compra">Compra</h2>
      <a class="btn btn--texto" href="#/compra">Ver la lista</a>
    </div>
    <p class="texto-2">${plural(items.length, 'producto', 'productos')}${urgentes ? `, ${plural(urgentes, 'urgente', 'urgentes')}` : ''}. ${coste}</p>
    <ul class="filas">
      ${items.slice(0, MAX_NOMBRES).map((i) => html`<li><div class="fila">
        <span class="fila__principal">
          <span class="fila__titulo">${i.nombre}</span>
          ${meta(i) && html`<span class="fila__meta num">${meta(i)}</span>`}
        </span>
        ${i.urgente && html`<span class="marca-urgente">urgente</span>`}
      </div></li>`)}
    </ul>
    <div class="bloque__pie">
      ${resto > 0 && html`<span class="tenue pequeno">y ${plural(resto, 'más', 'más')}</span>`}
      <${Boton} icono="plus" onClick=${() => navegar('/compra?buscar=1')}>Añadir<//>
    </div>
  </section>`;
}

function Sugerencias({ sugerencias, productos }) {
  const porId = new Map(productos.map((p) => [p.id, p]));
  const anadir = (s) => {
    const p = porId.get(s.productoId) || {};
    insertar('Lista', { productoId: s.productoId, cantidad: num(p.cantidadHabitual) || 1, unidad: p.unidad || null, urgente: false });
  };
  return html`<section class="bloque" aria-labelledby="hoy-sugerencias">
    <div class="bloque__cabecera"><h2 id="hoy-sugerencias">Quizá toque comprar</h2></div>
    <ul class="filas">
      ${sugerencias.slice(0, MAX_NOMBRES).map((s) => html`<li><div class="fila">
        <span class="fila__principal">
          <span class="fila__titulo">${s.nombre}</span>
          <span class="fila__meta">Cada ${plural(Math.round(s.medianaDias), 'día', 'días')}; la última, hace ${plural(s.diasDesde, 'día', 'días')}</span>
        </span>
        <${Boton} icono="plus" aria-label=${`Añadir ${s.nombre} a la lista`} onClick=${() => anadir(s)}>Añadir<//>
      </div></li>`)}
    </ul>
  </section>`;
}

export function Hoy() {
  const ahora = useAhora();
  const hoyIso = hoyMadrid(ahora);
  const clima = useClima(hoyIso, ahora);
  const lista = useTabla('Lista');
  const productos = useTabla('Productos');
  const compras = useTabla('Compras');
  const sync = useEstadoSync();

  const fase = faseCarga(lista.length > 0, sync);
  const sugerencias = globalThis.NH.shopping.suggestions(productos, compras, lista, hoyIso);

  let compra;
  if (fase === 'datos') {
    compra = html`<${Compra} lista=${lista} productos=${productos} />`;
  } else if (fase === 'cargando') {
    compra = html`<${Cargando} filas=${3} etiqueta="Cargando la compra" />`;
  } else if (fase === 'sin_sesion') {
    compra = html`<${ErrorEstado} titulo="No se puede mostrar la lista" texto="Vuelve a entrar con tu correo para verla." />`;
  } else if (fase === 'error') {
    compra = html`<${ErrorEstado} titulo="No se ha podido cargar la lista"
      texto=${sync.estado === 'sin_conexion' ? 'Aparecerá cuando vuelva la conexión.' : 'Inténtalo de nuevo en unos minutos.'}
      reintentar=${sincronizar} />`;
  } else if (sugerencias.length === 0) {
    compra = html`<${Vacio} titulo="La lista de la compra está vacía"
      texto="Lo que añadas aparecerá aquí y en los demás dispositivos."
      accion=${html`<${Boton} icono="plus" onClick=${() => navegar('/compra?buscar=1')}>Añadir a la lista<//>`} />`;
  } else {
    compra = html`<section class="bloque" aria-labelledby="hoy-compra">
      <div class="bloque__cabecera"><h2 id="hoy-compra">Compra</h2><a class="btn btn--texto" href="#/compra">Ver la lista</a></div>
      <p class="texto-2">La lista está vacía.</p>
    </section>`;
  }

  return html`
    <${Cabecera} titulo=${saludo(Math.floor(horaDecimal(ahora)))} subtitulo=${capitaliza(fechaLarga(hoyIso))} />
    <section class="dia" aria-label="El día">
      <${Tiempo} clima=${clima} ahora=${ahora} />
      ${clima.datos && html`<${Franja} horas=${clima.datos.horas} ahora=${ahora} marcas=${[]} />`}
    </section>
    <div class="hoy__rejilla">
      ${compra}
      ${(fase === 'datos' || fase === 'vacio') && sugerencias.length > 0 && html`<${Sugerencias} sugerencias=${sugerencias} productos=${productos} />`}
    </div>`;
}
