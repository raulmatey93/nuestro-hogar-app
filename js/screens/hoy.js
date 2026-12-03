import { html, useEffect, useState } from '../vendor/standalone.module.js';
import { Cabecera } from '../ui/shell.js';
import { Boton, Campo } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { Franja, horaDecimal, diaFranja } from '../ui/franja.js';
import { llamar } from '../api.js';
import * as db from '../db.js';
import { useTabla, useEstadoSync, insertar, sincronizar } from '../store.js';
import { faseCarga } from '../lib/carga.js';
import { saludo, fechaLarga, hoyMadrid, relativo } from '../lib/dates.js';
import { euros, cantidad, numero } from '../lib/format.js';
import { navegar } from '../router.js';
import { TarjetaTareas } from './hoy-tareas.js';
import { TarjetaDinero } from './hoy-dinero.js';
import { TarjetaPiscina } from './hoy-piscina.js';
import { TarjetaAgenda } from './hoy-agenda.js';
import { TarjetaPaquetes, marcasPaquetes } from './hoy-paquetes.js';
import { TarjetaBebe } from './hoy-bebe.js';

const REFRESCO_CLIMA = 30 * 60 * 1000;
const REFRESCO_TRAYECTO = 10 * 60 * 1000;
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

const RELOJ = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: 'numeric', minute: '2-digit' });
const capitaliza = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const grados = (v) => (num(v) === null ? null : `${Math.round(v)}°`);
const decimal = (v) => (num(v) === null ? null : numero(Math.round(v * 10) / 10));
const horaCorta = (hhmm) => (typeof hhmm === 'string' && hhmm.length >= 5 ? hhmm.replace(/^0/, '') : null);

function enumerar(partes) {
  if (partes.length < 2) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

function useAhora() {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 60000);
    return () => clearInterval(t);
  }, []);
  return ahora;
}

/** clima.hoy con la última previsión del día guardada en el dispositivo (sirve sin conexión). */
export function useClima(hoyIso, ahora) {
  const [s, setS] = useState({ datos: null, error: null, cargando: true });

  const cargar = async () => {
    setS((p) => ({ ...p, cargando: true }));
    try {
      // Guardar la previsión toma el candado del servidor, que una sincronización larga puede tener ocupado.
      const datos = await llamar('clima.hoy', {}, { tiempoMaxMs: 30000 });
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
  return { ...s, datos, deOtroDia: !!s.datos && !datos, reintentar: cargar };
}

// ---------- El tiempo ----------

function Tiempo({ clima, ahora }) {
  const { datos, error, cargando, deOtroDia, reintentar } = clima;
  if (!datos) {
    if (cargando) return html`<${Cargando} filas=${3} etiqueta="Cargando el tiempo" />`;
    if (error && error.code === 'clima_sin_ubicacion') {
      return html`<${Vacio} titulo="Falta la ubicación de casa" texto=${error.message}
        accion=${html`<a class="btn" href="#/ajustes">Ir a Ajustes</a>`} />`;
    }
    if (error && error.red) {
      return html`<${ErrorEstado} titulo="Sin conexión" texto="El tiempo aparecerá cuando vuelva la conexión." reintentar=${reintentar} />`;
    }
    const texto = (error && error.message)
      || (deOtroDia ? 'La única previsión que ha llegado es de otro día. Vuelve a intentarlo en un momento.' : 'Inténtalo de nuevo en un momento.');
    return html`<${ErrorEstado} titulo="No se ha podido cargar el tiempo" texto=${texto} reintentar=${reintentar} />`;
  }

  const { actual = {}, hoy = {}, manana = null } = datos;
  const nota = error
    ? `${error.red ? 'Sin conexión' : 'No se ha podido actualizar'}: previsión de ${relativo(datos.actualizado, ahora)}.`
    : datos.obsoleto ? `El servicio del tiempo no responde: previsión de ${relativo(datos.actualizado, ahora)}.`
      : ahora.getTime() - Date.parse(datos.actualizado) > REFRESCO_CLIMA ? `Previsión de ${relativo(datos.actualizado, ahora)}.` : null;

  const extremos = [grados(hoy.max) && `máxima ${grados(hoy.max)}`, grados(hoy.min) && `mínima ${grados(hoy.min)}`].filter(Boolean);
  const sensacion = grados(actual.sensacion);
  const lineaSensacion = [
    sensacion && sensacion !== grados(actual.temp) ? `sensación de ${sensacion}` : null,
    extremos.length ? enumerar(extremos) : null,
  ].filter(Boolean).join('; ');

  const sol = horaCorta(hoy.amanecer) && horaCorta(hoy.atardecer) ? `${horaCorta(hoy.amanecer)} a ${horaCorta(hoy.atardecer)}` : null;
  const mananaTexto = manana && (grados(manana.max) || grados(manana.min))
    ? [grados(manana.max) && grados(manana.min) ? `${grados(manana.max)} y ${grados(manana.min)}` : (grados(manana.max) || grados(manana.min)),
      num(manana.lluviaMax) !== null ? `lluvia ${manana.lluviaMax} %` : null].filter(Boolean).join(', ')
    : null;

  const datosDia = [
    ['humedad', 'Humedad', num(actual.hr) === null ? null : `${Math.round(actual.hr)} %`],
    ['gota', 'Punto de rocío', grados(actual.rocio)],
    ['lluvia', 'Lluvia hoy', num(hoy.lluviaMax) === null ? null : `${hoy.lluviaMax} %`],
    ['viento', 'Viento', num(actual.viento) === null ? null : `${Math.round(actual.viento)} km/h`],
    ['amanecer', 'Sol', sol],
    ['calendario', 'Mañana', mananaTexto],
  ].filter(([, , v]) => v !== null);

  return html`<div class="cielo">
    <div class="cielo__ahora">
      ${num(actual.temp) !== null && html`<p class="cielo__temp">${Math.round(actual.temp)}°</p>`}
      <div class="cielo__textos">
        <p class="cielo__estado">
          <${Icono} nombre=${iconoTiempo(actual.codigo, ahora)} tam=${22} />
          <span>${actual.texto ? capitaliza(actual.texto) : 'Ahora'}</span>
        </p>
        ${lineaSensacion && html`<p class="texto-2">${capitaliza(lineaSensacion)}</p>`}
        ${datos.ubicacion && html`<p class="tenue pequeno">${datos.ubicacion}</p>`}
      </div>
    </div>
    ${datosDia.length > 0 && html`<dl class="datos">
      ${datosDia.map(([icono, k, v]) => html`<div class="datos__celda">
        <dt><${Icono} nombre=${icono} tam=${16} />${k}</dt>
        <dd class="num">${v}</dd>
      </div>`)}
    </dl>`}
    ${nota && html`<p class="nota" role="status"><${Icono} nombre=${error && error.red ? 'sin-conexion' : 'reloj'} tam=${16} />${nota}</p>`}
  </div>`;
}

// ---------- Ventilar ----------

function finDeVentana(v) {
  const ultima = v.horas[v.horas.length - 1];
  const h = Number(ultima.slice(11, 13)) + 1;
  return `${ultima.slice(0, 11)}${String(Math.min(h, 23)).padStart(2, '0')}:${h > 23 ? '59' : '00'}`;
}

function horasTexto(v, hoyIso) {
  const d = Number(v.desde.slice(0, 2));
  const h = Number(v.hasta.slice(0, 2));
  return v.horas[0].slice(0, 10) === hoyIso ? `De ${d} a ${h} h` : `Mañana, de ${d} a ${h} h`;
}

export function MedicionHoja({ abierta, onCerrar, ultima }) {
  const [temp, setTemp] = useState('');
  const [hr, setHr] = useState('');
  const [errores, setErrores] = useState({});
  useEffect(() => {
    if (abierta) { setTemp(''); setHr(''); setErrores({}); }
  }, [abierta]);

  const leerNum = (s) => {
    const v = Number(String(s).replace(',', '.').trim());
    return String(s).trim() === '' || !Number.isFinite(v) ? null : v;
  };
  const guardar = (e) => {
    e.preventDefault();
    const t = leerNum(temp);
    const h = leerNum(hr);
    const err = {};
    if (t === null || t < -10 || t > 45) err.temp = 'Escribe la temperatura de dentro, entre −10 y 45 °C.';
    if (h === null || h < 1 || h > 100) err.hr = 'Escribe la humedad relativa, entre 1 y 100 %.';
    setErrores(err);
    if (Object.keys(err).length) return;
    insertar('Lecturas', { fecha: new Date().toISOString(), lugar: 'interior', temperatura: t, humedad: h, origen: 'manual' });
    onCerrar();
  };

  return html`<${Hoja} abierta=${abierta} titulo="Humedad de dentro" onCerrar=${onCerrar}>
    <form class="formulario" onSubmit=${guardar} novalidate>
      <p class="texto-2">Lee el higrómetro de casa. Con este dato, la recomendación compara el aire de dentro con el de fuera.</p>
      <div class="formulario__par">
        <${Campo} etiqueta="Temperatura (°C)" name="temp" inputmode="decimal" autocomplete="off" value=${temp}
          onInput=${(e) => setTemp(e.currentTarget.value)} error=${errores.temp}
          placeholder=${ultima ? numero(ultima.temp) : '21'} />
        <${Campo} etiqueta="Humedad (%)" name="hr" inputmode="numeric" autocomplete="off" value=${hr}
          onInput=${(e) => setHr(e.currentTarget.value)} error=${errores.hr}
          placeholder=${ultima ? String(Math.round(ultima.hr)) : '60'} />
      </div>
      <${Boton} tipo="primario" type="submit" ancho>Guardar medición<//>
    </form>
  <//>`;
}

function Ventilacion({ clima, lecturas, ahora }) {
  const [medir, setMedir] = useState(false);
  const datos = clima.datos;
  if (!datos || !globalThis.NH.ventilacion) return null;
  const mes = Number(hoyMadrid(ahora).slice(5, 7));
  const r = globalThis.NH.ventilacion.recomendar({ horas: datos.horas, lecturas, ahoraMs: ahora.getTime(), mes });
  const v = r.ventana;
  const dentro = r.interior;

  const fuera = v
    ? [grados(v.tOut), num(v.hrOut) !== null ? `${Math.round(v.hrOut)} %` : null, decimal(v.ahOut) && `${decimal(v.ahOut)} g/m³`]
    : [];
  const dentroTexto = dentro
    ? [num(dentro.temp) === null ? null : `${decimal(dentro.temp)}°`, `${Math.round(dentro.hr)} %`, decimal(dentro.ah) && `${decimal(dentro.ah)} g/m³`]
    : [];
  const edad = dentro
    ? (dentro.confianza === 'medido' ? `medido ${relativo(dentro.fecha, ahora)}` : `medido ${relativo(dentro.fecha, ahora)}, puede haber cambiado`)
    : null;

  return html`<section class="bloque ventila" aria-labelledby="hoy-ventilar">
    <div class="bloque__cabecera">
      <h2 id="hoy-ventilar">Ventilar</h2>
      ${v && v.eficacia && html`<span class="marca">${v.eficacia}</span>`}
    </div>
    ${v ? html`
      <p class="ventila__hora num">${horasTexto(v, hoyMadrid(ahora))}</p>
      ${v.duracion && html`<p class="ventila__tiempo">Abre las ventanas ${v.duracion.texto}</p>`}
      <p class="texto-2">${v.motivo}.</p>
    ` : html`
      <p class="ventila__hora">Hoy no conviene ventilar</p>
      <p class="texto-2">${r.nota || 'No hay horas sin lluvia ni viento fuerte en las próximas 24 h.'}</p>
    `}
    <dl class="comparativa">
      ${v && html`<div class="comparativa__fila">
        <dt>Fuera, a esa hora</dt>
        <dd class="num">${fuera.filter(Boolean).join(', ')}</dd>
      </div>`}
      <div class="comparativa__fila">
        <dt>Dentro</dt>
        <dd class=${dentro ? 'num' : 'tenue'}>${dentro ? dentroTexto.filter(Boolean).join(', ') : 'sin medir'}</dd>
      </div>
      ${v && !v.tDentroSupuesta && num(v.hrAlCalentar) !== null && html`<div class="comparativa__fila">
        <dt>Ese aire, ya caliente</dt>
        <dd class="num">${Math.round(v.hrAlCalentar)} % de humedad</dd>
      </div>`}
    </dl>
    ${r.deshumidificador === 'conviene' && html`<p class="nota nota--aviso"><${Icono} nombre="alerta" tam=${16} />El deshumidificador conviene: dentro hay ${Math.round(dentro.hr)} % y no hay una hora buena para ventilar en las próximas 6 h.</p>`}
    ${r.deshumidificador === 'opcional' && html`<p class="nota"><${Icono} nombre="gota" tam=${16} />Deshumidificador opcional: dentro hay ${Math.round(dentro.hr)} %; lo cómodo es entre 40 y 60 %.</p>`}
    ${!dentro && v && html`<p class="tenue pequeno">${r.nota || 'Sin medición de dentro: se supone que dentro hay unos 20°.'}</p>`}
    ${edad && html`<p class="tenue pequeno">Dentro: ${edad}.</p>`}
    <div class="bloque__pie">
      <${Boton} icono="gota" onClick=${() => setMedir(true)}>${dentro ? 'Nueva medición' : 'Apuntar humedad de dentro'}<//>
    </div>
    <${MedicionHoja} abierta=${medir} onCerrar=${() => setMedir(false)} ultima=${dentro} />
  </section>`;
}

/** La ventana de ventilación como marca de la franja. */
function marcasVentilar(clima, lecturas, ahora) {
  if (!clima.datos || !globalThis.NH.ventilacion) return [];
  const r = globalThis.NH.ventilacion.recomendar({
    horas: clima.datos.horas, lecturas, ahoraMs: ahora.getTime(), mes: Number(hoyMadrid(ahora).slice(5, 7)),
  });
  if (!r.ventana || !r.ventana.horas || !r.ventana.horas.length) return [];
  return [{ desde: r.ventana.horas[0], hasta: finDeVentana(r.ventana), tipo: 'ventilar', etiqueta: 'Ventilar' }];
}

// ---------- Volver a casa ----------

function posicion() {
  return new Promise((resolver, rechazar) => navigator.geolocation.getCurrentPosition(resolver, rechazar,
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 }));
}

function useTrayecto() {
  const [s, setS] = useState({ estado: 'inicial', datos: null, error: null });

  const calcular = async () => {
    if (!('geolocation' in navigator)) { setS({ estado: 'sin_soporte', datos: null, error: null }); return; }
    setS((p) => ({ ...p, estado: 'calculando' }));
    let pos;
    try {
      pos = await posicion();
    } catch (e) {
      setS((p) => ({ ...p, estado: e && e.code === 1 ? 'denegado' : 'sin_posicion', error: null }));
      return;
    }
    try {
      const datos = await llamar('trayecto.casa', { lat: pos.coords.latitude, lon: pos.coords.longitude }, { tiempoMaxMs: 20000 });
      setS({ estado: 'ok', datos, error: null });
      db.guardar('trayecto', datos).catch(() => {});
    } catch (error) {
      setS((p) => ({ ...p, estado: 'error', error }));
    }
  };

  useEffect(() => {
    let vivo = true;
    db.leer('trayecto').catch(() => null).then((g) => {
      if (vivo && g && g.calculado && Date.now() - Date.parse(g.calculado) < REFRESCO_TRAYECTO) {
        setS((p) => (p.datos ? p : { estado: 'ok', datos: g, error: null }));
      }
    });
    // Solo se calcula solo si el permiso ya está concedido: el primer permiso lo pide un toque.
    const auto = () => {
      if (!navigator.permissions || !navigator.permissions.query) return;
      navigator.permissions.query({ name: 'geolocation' })
        .then((p) => { if (vivo && p.state === 'granted') calcular(); }).catch(() => {});
    };
    auto();
    const alMirar = () => {
      if (document.hidden) return;
      setS((p) => {
        const viejo = p.estado === 'ok' && p.datos && Date.now() - Date.parse(p.datos.calculado || 0) > REFRESCO_TRAYECTO;
        if (viejo) auto();
        return p;
      });
    };
    document.addEventListener('visibilitychange', alMirar);
    return () => { vivo = false; document.removeEventListener('visibilitychange', alMirar); };
  }, []);

  return { ...s, calcular };
}

function minutos(seg) {
  const m = Math.max(1, Math.round(seg / 60));
  if (m < 60) return { cifra: String(m), unidad: 'min' };
  const h = Math.floor(m / 60);
  const r = m % 60;
  return { cifra: r ? `${h} h ${r}` : String(h), unidad: r ? 'min' : 'h' };
}

function Trayecto({ ahora }) {
  const t = useTrayecto();
  const ocupado = t.estado === 'calculando';
  const accion = html`<${Boton} icono="navegar" ocupado=${ocupado} disabled=${ocupado} onClick=${t.calcular}>
    ${ocupado ? 'Calculando…' : t.datos ? 'Volver a calcular' : 'Calcular desde aquí'}<//>`;

  let cuerpo;
  if (t.datos && t.datos.enCasa) {
    cuerpo = html`<p class="trayecto__cifra">En casa</p>
      <p class="texto-2">Estás a menos de ${t.datos.casaExacta ? '300 m' : '1 km'} de casa.</p>`;
  } else if (t.datos) {
    const seg = num(t.datos.segundosTrafico) !== null ? t.datos.segundosTrafico : t.datos.segundos;
    const m = minutos(seg);
    const km = num(t.datos.metros) !== null ? `${numero(Math.round(t.datos.metros / 100) / 10)} km en coche` : 'En coche';
    cuerpo = html`<p class="trayecto__cifra num">${m.cifra}<span class="trayecto__unidad"> ${m.unidad}</span></p>
      <p class="texto-2">${km}${t.datos.via ? ` por ${t.datos.via}` : ''}.</p>
      <p class="tenue pequeno">${num(t.datos.segundosTrafico) !== null ? 'Con el tráfico previsto' : 'Sin contar el tráfico'}; calculado ${relativo(t.datos.calculado, ahora)}.${t.datos.casaExacta ? '' : ' Con la casa aproximada (±1 km).'}</p>`;
  } else if (t.estado === 'inicial' || t.estado === 'calculando') {
    cuerpo = html`<p class="texto-2">Cuánto tardas en coche desde donde estés, con el tráfico de ahora.</p>`;
  }

  let problema = null;
  if (t.estado === 'denegado') {
    problema = html`<p class="nota nota--aviso"><${Icono} nombre="lugar" tam=${16} />El móvil no deja usar la ubicación. Actívala para esta app en los ajustes de privacidad del iPhone y vuelve a intentarlo.</p>`;
  } else if (t.estado === 'sin_posicion') {
    problema = html`<p class="nota nota--aviso"><${Icono} nombre="lugar" tam=${16} />El móvil no ha dado la ubicación a tiempo. Vuelve a intentarlo con más cobertura.</p>`;
  } else if (t.estado === 'sin_soporte') {
    problema = html`<p class="nota">Este navegador no da la ubicación.</p>`;
  } else if (t.estado === 'error' && t.error && t.error.code === 'casa_sin_ubicacion') {
    problema = html`<p class="nota nota--aviso"><${Icono} nombre="casa" tam=${16} />Falta la ubicación de casa. <a href="#/ajustes">Ponla en Ajustes</a>.</p>`;
  } else if (t.estado === 'error') {
    problema = html`<p class="nota nota--aviso"><${Icono} nombre=${t.error && t.error.red ? 'sin-conexion' : 'alerta'} tam=${16} />${t.error && t.error.red ? 'Sin conexión: vuelve a intentarlo cuando haya red.' : (t.error && t.error.message) || 'No se ha podido calcular.'}</p>`;
  }

  return html`<section class="bloque" aria-labelledby="hoy-trayecto" aria-busy=${ocupado ? 'true' : 'false'}>
    <div class="bloque__cabecera"><h2 id="hoy-trayecto">Volver a casa</h2></div>
    ${cuerpo}
    ${problema}
    <div class="bloque__pie">${accion}</div>
  </section>`;
}

// ---------- Compra ----------

function Compra({ lista, productos }) {
  const porId = new Map(productos.map((p) => [p.id, p]));
  const items = lista
    .map((i) => ({ ...i, nombre: (porId.get(i.productoId) || {}).nombre || 'Producto sin nombre' }))
    .sort((a, b) => (Number(!!b.urgente) - Number(!!a.urgente)) || a.nombre.localeCompare(b.nombre, 'es'));
  const urgentes = items.filter((i) => i.urgente).length;
  const est = globalThis.NH.shopping.estimate(lista, productos);
  const resto = items.length - MAX_NOMBRES;
  // «1» o «1 ud» no dicen nada: la cantidad solo se muestra con una unidad de verdad o si no es 1.
  const meta = (i) => ((i.unidad && i.unidad !== 'ud') || (num(i.cantidad) !== null && i.cantidad !== 1) ? cantidad(i.cantidad, i.unidad) : null);

  return html`<section class="bloque" aria-labelledby="hoy-compra">
    <div class="bloque__cabecera">
      <h2 id="hoy-compra">Compra</h2>
      <a class="btn btn--texto" href="#/compra">Ver la lista</a>
    </div>
    <div class="cifras">
      <p class="cifra"><span class="cifra__valor num">${items.length}</span><span class="cifra__etiqueta">${items.length === 1 ? 'producto' : 'productos'}${urgentes ? `, ${plural(urgentes, 'urgente', 'urgentes')}` : ''}</span></p>
      ${est.conPrecio > 0 && html`<p class="cifra"><span class="cifra__valor num">≈ ${euros(est.total)}</span>
        <span class="cifra__etiqueta">${est.sinPrecio ? `${plural(est.sinPrecio, 'producto', 'productos')} sin precio` : 'con los últimos precios'}</span></p>`}
    </div>
    ${est.conPrecio === 0 && html`<p class="tenue pequeno">Aún sin precios: importa los tickets de Mercadona en Compra, Historial.</p>`}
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

// ---------- Necesita atención ----------

// Tablas que leen los avisos de los módulos (99-avisos.js). Las que no existan en la réplica llegan vacías.
const TABLAS_AVISOS = ['Tareas', 'Elementos', 'Incidencias', 'Servicios', 'Facturas', 'Movimientos', 'Categorias',
  'PiscinaLecturas', 'PiscinaOperaciones', 'Pedidos', 'Documentos', 'Vacunas', 'Personas', 'Lecturas', 'Ajustes', 'Aplazados'];

function useDatosAvisos() {
  const datos = {};
  // Siempre las mismas tablas en el mismo orden: el número de hooks no cambia entre pintados.
  for (const t of TABLAS_AVISOS) datos[t] = useTabla(t);
  return datos;
}

const APLAZAR = [
  { dias: 1, etiqueta: 'Hasta mañana' },
  { dias: 3, etiqueta: 'Tres días' },
  { dias: 7, etiqueta: 'Una semana' },
];

function Atencion({ hoyIso, ahora }) {
  const datos = useDatosAvisos();
  const [aplazando, setAplazando] = useState(null);
  if (!globalThis.NH.avisos) return null;
  const ajustes = {};
  for (const a of datos.Ajustes) ajustes[a.id] = a.valor;
  const { avisos, total } = globalThis.NH.avisos.calcular(datos, { hoy: hoyIso, ahoraMs: ahora.getTime(), ajustes });
  if (!avisos.length) return null;
  const aplazar = (dias) => {
    insertar('Aplazados', { clave: aplazando.clave, hasta: globalThis.NH.avisos.sumarDias(hoyIso, dias) });
    setAplazando(null);
  };
  return html`<section class="bloque atencion" aria-labelledby="hoy-atencion">
    <div class="bloque__cabecera"><h2 id="hoy-atencion">Necesita atención</h2>
      ${total > avisos.length && html`<span class="texto-2">${plural(total - avisos.length, 'más', 'más')}</span>`}</div>
    <ul class="filas">
      ${avisos.map((a) => html`<li class="atencion__fila">
        <span class="fila__principal">
          <span class="fila__titulo">${a.gravedad === 3 && html`<span class="marca-urgente">urgente</span> `}${a.titulo}</span>
          ${a.texto && html`<span class="fila__meta">${a.texto}</span>`}
        </span>
        <span class="atencion__acciones">
          <a class="btn btn--texto" href=${'#' + a.ruta}>${a.accion || 'Ver'}</a>
          <button type="button" class="btn btn--texto" onClick=${() => setAplazando(a)} aria-label=${`Aplazar: ${a.titulo}`}>Aplazar</button>
        </span>
      </li>`)}
    </ul>
    <${Hoja} abierta=${!!aplazando} titulo="Aplazar el aviso" onCerrar=${() => setAplazando(null)}>
      ${aplazando && html`<p class="texto-2">${aplazando.titulo}. No volverá a salir hasta la fecha que elijas.</p>
        <div class="formulario__acciones">
          ${APLAZAR.map((o) => html`<${Boton} onClick=${() => aplazar(o.dias)}>${o.etiqueta}<//>`)}
        </div>`}
    <//>
  </section>`;
}

export function Hoy() {
  const ahora = useAhora();
  const hoyIso = hoyMadrid(ahora);
  const clima = useClima(hoyIso, ahora);
  const lista = useTabla('Lista');
  const productos = useTabla('Productos');
  const compras = useTabla('Compras');
  const lecturas = useTabla('Lecturas');
  const sync = useEstadoSync();

  const fase = faseCarga(lista.length > 0, sync);
  const sugerencias = globalThis.NH.shopping.suggestions(productos, compras, lista, hoyIso);
  const pedidos = useTabla('Pedidos');
  const dia = diaFranja(ahora);
  // Las citas no van en la gráfica: en una hora no cabe su nombre (salía «Rev») y ya están enteras en «Citas», debajo.
  const marcas = [...marcasVentilar(clima, lecturas, ahora), ...marcasPaquetes(pedidos, hoyIso)];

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
    <${Cabecera} titulo=${saludo(Math.floor(horaDecimal(ahora)))} subtitulo=${`${capitaliza(fechaLarga(hoyIso))}, ${RELOJ.format(ahora)}`} />
    <section class="dia" aria-label="El tiempo de hoy">
      <${Tiempo} clima=${clima} ahora=${ahora} />
      ${clima.datos && html`<${Franja} horas=${clima.datos.horas} ahora=${ahora} marcas=${marcas} dia=${dia} />`}
    </section>
    <${Atencion} hoyIso=${hoyIso} ahora=${ahora} />
    <div class="hoy__rejilla">
      <${TarjetaTareas} hoyIso=${hoyIso} ahora=${ahora} />
      <${TarjetaAgenda} hoyIso=${hoyIso} ahora=${ahora} />
      ${clima.datos && html`<${Ventilacion} clima=${clima} lecturas=${lecturas} ahora=${ahora} />`}
      <${Trayecto} ahora=${ahora} />
      ${compra}
      ${(fase === 'datos' || fase === 'vacio') && sugerencias.length > 0 && html`<${Sugerencias} sugerencias=${sugerencias} productos=${productos} />`}
      <${TarjetaPaquetes} hoyIso=${hoyIso} ahora=${ahora} />
      <${TarjetaDinero} hoyIso=${hoyIso} ahora=${ahora} />
      <${TarjetaPiscina} hoyIso=${hoyIso} ahora=${ahora} />
      <${TarjetaBebe} hoyIso=${hoyIso} ahora=${ahora} />
    </div>`;
}
