import { html, useState, useEffect, useCallback } from '../vendor/standalone.module.js';
import { Cabecera } from '../ui/shell.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { Cargando, ErrorEstado } from '../ui/states.js';
import { llamar } from '../api.js';
import * as db from '../db.js';
import { useTabla, useEstadoSync, cambiar, actorActual, detener } from '../store.js';
import { relativo } from '../lib/dates.js';
import { AjustesCorreo } from './ajustes-correo.js';
import { olvidarAgenda } from './agenda-datos.js';
import {
  mensajeError, mensajeGeolocalizacion, redondearUbicacion, ordenarDispositivos, aplicarModo, esModo,
} from '../lib/acceso.js';

/**
 * Cierra la sesión: para la réplica (una ronda en vuelo no puede reescribir 'estado'), avisa al
 * servidor (si no hay red, da igual) y borra lo de esta cuenta del dispositivo.
 */
async function cerrarSesion() {
  await detener();
  try { await llamar('auth.logout'); } catch { /* sin red: se cierra igualmente en este dispositivo */ }
  await Promise.all(['token', 'actor', 'estado', 'clima', 'trayecto'].map((k) => db.borrar(k).catch(() => {})));
  await olvidarAgenda();
  location.reload();
}

function Seccion({ titulo, ayuda, children }) {
  return html`<section class="ajustes__seccion">
    <div class="ajustes__titulo"><h2>${titulo}</h2>${ayuda && html`<p class="texto-2">${ayuda}</p>`}</div>
    ${children}
  </section>`;
}

function Persona({ personas }) {
  const yo = personas.find((p) => p.id === actorActual());
  return html`<${Seccion} titulo="Persona actual">
    <p class="ajustes__valor">${yo ? yo.nombre : 'Sin cargar todavía'}</p>
  <//>`;
}

function Dispositivos({ personas, alCerrarSesion }) {
  const [est, setEst] = useState({ cargando: true, lista: [], error: '' });
  const [quitar, setQuitar] = useState(null);
  const [fallo, setFallo] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    setEst((e) => ({ ...e, cargando: true, error: '' }));
    try {
      setEst({ cargando: false, lista: ordenarDispositivos(await llamar('auth.devices')), error: '' });
    } catch (err) {
      setEst({ cargando: false, lista: [], error: mensajeError(err) });
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const nombreDe = (id) => (personas.find((p) => p.id === id) || {}).nombre || 'Otra persona';
  const cerrar = () => { setQuitar(null); setFallo(''); };

  const confirmar = async () => {
    if (quitar.actual) { setOcupado(true); await alCerrarSesion(); return; }
    setOcupado(true);
    setFallo('');
    try {
      await llamar('auth.revokeDevice', { deviceId: quitar.id });
      cerrar();
      cargar();
    } catch (err) {
      setFallo(mensajeError(err));
      if (err && err.code === 'no_encontrado') cargar(); // ya no existe: se refresca la lista
    } finally {
      setOcupado(false);
    }
  };

  return html`<${Seccion} titulo="Dispositivos" ayuda="Quien tenga acceso desde un dispositivo ve los datos de la familia. Quita los que ya no uses.">
    ${est.cargando && est.lista.length === 0 && html`<${Cargando} filas=${2} />`}
    ${est.error && html`<${ErrorEstado} titulo="No se han podido cargar los dispositivos" texto=${est.error} reintentar=${cargar} />`}
    ${est.lista.length > 0 && html`<ul class="filas">
      ${est.lista.map((d) => html`<li><div class="fila">
        <span class="ajustes__icono"><${Icono} nombre="movil" tam=${20} /></span>
        <span class="fila__principal">
          <span class="fila__titulo">${d.nombre}${d.actual && html` <span class="ajustes__etiqueta">Este dispositivo</span>`}</span>
          <span class="fila__meta">${nombreDe(d.personaId)}</span>
          <span class="fila__meta">Último uso ${relativo(d.ultimoUso)}</span>
        </span>
        <${Boton} tipo="texto" aria-label=${`Quitar acceso a ${d.nombre}`} onClick=${() => setQuitar(d)}>Quitar acceso<//>
      </div></li>`)}
    </ul>`}
    <${Hoja} abierta=${!!quitar} titulo="Quitar acceso" onCerrar=${cerrar}
      pie=${html`<${Boton} onClick=${cerrar} disabled=${ocupado}>Cancelar<//>
        <${Boton} tipo="primario" onClick=${confirmar} ocupado=${ocupado} disabled=${ocupado}>Quitar acceso<//>`}>
      ${quitar && html`<p>${quitar.actual
        ? 'Este es el dispositivo que estás usando: se cerrará tu sesión aquí y tendrás que pedir un código para volver a entrar.'
        : `«${quitar.nombre}» dejará de poder entrar y tendrá que pedir un código nuevo.`}</p>`}
      ${fallo && html`<p class="ajustes__error" role="alert">${fallo}</p>`}
    <//>
  <//>`;
}

/** El valor de la fila puede llegar como objeto o, si algo lo serializó, como texto JSON. */
function leerUbicacion(fila) {
  let v = fila && fila.valor;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  return v && typeof v === 'object' ? v : null;
}

/**
 * Sin fila propia, el servidor usa la ubicación de su configuración: el nombre que de verdad
 * usa el tiempo es el de la última respuesta de clima.hoy (guardada en 'clima' o pedida ahora).
 * null si el servidor dice que no hay ubicación o aún no se sabe.
 */
function useNombreClima() {
  const [nombre, setNombre] = useState(null);
  useEffect(() => {
    let vivo = true;
    db.leer('clima').then((c) => { if (vivo && c && c.ubicacion) setNombre(c.ubicacion); }).catch(() => {});
    llamar('clima.hoy').then((c) => { if (vivo) setNombre((c && c.ubicacion) || null); })
      .catch((err) => { if (vivo && err && err.code === 'clima_sin_ubicacion') setNombre(null); });
    return () => { vivo = false; };
  }, []);
  return nombre;
}

function Ubicacion() {
  const filas = useTabla('Ajustes');
  const actual = leerUbicacion(filas.find((f) => f.id === 'ubicacion'));
  const nombreClima = useNombreClima();
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState({ texto: '', error: false });
  const [borrador, setBorrador] = useState(null); // {lat, lon, nombre}
  const [errorNombre, setErrorNombre] = useState('');

  const usarMovil = () => {
    setAviso({ texto: '', error: false });
    if (!navigator.geolocation) { setAviso({ texto: mensajeGeolocalizacion(2), error: true }); return; }
    setBuscando(true);
    navigator.geolocation.getCurrentPosition((pos) => {
      setBuscando(false);
      const r = redondearUbicacion(pos.coords.latitude, pos.coords.longitude);
      if (!r) { setAviso({ texto: mensajeGeolocalizacion(2), error: true }); return; }
      setBorrador({ ...r, nombre: (actual && actual.nombre) || '', exacta: { lat: pos.coords.latitude, lon: pos.coords.longitude } });
    }, (err) => {
      setBuscando(false);
      setAviso({ texto: mensajeGeolocalizacion(err && err.code), error: true });
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
  };

  const cerrar = () => { setBorrador(null); setErrorNombre(''); };
  const guardar = (e) => {
    e.preventDefault();
    const nombre = borrador.nombre.trim();
    if (!nombre) { setErrorNombre('Ponle un nombre al lugar, por ejemplo el de tu ciudad.'); return; }
    cambiar('Ajustes', 'ubicacion', { valor: { lat: borrador.lat, lon: borrador.lon, nombre } });
    const exacta = borrador.exacta;
    cerrar();
    setAviso({ texto: 'Ubicación guardada.', error: false });
    // La posición exacta solo la guarda el servidor, para calcular el trayecto a casa; no viaja a los móviles.
    if (exacta) {
      llamar('casa.fijar', exacta).catch(() => setAviso({
        texto: 'Ubicación guardada para el tiempo. La posición exacta para «Volver a casa» no se ha podido guardar: vuelve a usar la ubicación del móvil con conexión.',
        error: true,
      }));
    }
  };
  const puedeRenombrar = actual && Number.isFinite(actual.lat) && Number.isFinite(actual.lon);

  return html`<${Seccion} titulo="Ubicación de casa" ayuda="Para el tiempo se guarda redondeada, a un kilómetro más o menos. Para «Volver a casa», el servidor guarda además la posición exacta, sin enviarla a los móviles. Usa la ubicación estando en casa.">
    <p class="ajustes__valor">${(actual && actual.nombre) || nombreClima || 'Sin configurar'}</p>
    <div class="ajustes__acciones">
      <${Boton} icono="movil" onClick=${usarMovil} ocupado=${buscando} disabled=${buscando}>Usar la ubicación de este móvil<//>
      ${puedeRenombrar && html`<${Boton} tipo="texto" onClick=${() => setBorrador({ lat: actual.lat, lon: actual.lon, nombre: actual.nombre || '' })}>Cambiar el nombre<//>`}
    </div>
    ${buscando && html`<p class="texto-2" role="status">Buscando tu ubicación</p>`}
    ${aviso.texto && html`<p class=${aviso.error ? 'ajustes__error' : 'texto-2'} role=${aviso.error ? 'alert' : 'status'}>${aviso.texto}</p>`}
    <${Hoja} abierta=${!!borrador} titulo="Ubicación de casa" onCerrar=${cerrar}
      pie=${html`<${Boton} onClick=${cerrar}>Cancelar<//><${Boton} tipo="primario" type="submit" form="form-ubicacion">Guardar<//>`}>
      <form id="form-ubicacion" onSubmit=${guardar} noValidate>
        <${Campo} etiqueta="Nombre del lugar" name="ubicacion-nombre" autocomplete="off" maxlength="60"
          value=${borrador ? borrador.nombre : ''} error=${errorNombre}
          ayuda="Es lo que verás junto al tiempo."
          onInput=${(e) => { setBorrador({ ...borrador, nombre: e.currentTarget.value }); setErrorNombre(''); }} />
      </form>
    <//>
  <//>`;
}

const OPCIONES_MODO = [['auto', 'Automático'], ['claro', 'Claro'], ['oscuro', 'Oscuro']];

function Apariencia() {
  const [modo, setModo] = useState('auto');
  useEffect(() => { db.leer('modo').then((m) => { if (esModo(m)) setModo(m); }).catch(() => {}); }, []);
  const elegir = (m) => { setModo(m); aplicarModo(m); db.guardar('modo', m).catch(() => {}); };
  return html`<${Seccion} titulo="Apariencia" ayuda="Se guarda solo en este dispositivo. Automático sigue el modo del sistema.">
    <div class="chips" role="group" aria-label="Apariencia">
      ${OPCIONES_MODO.map(([id, etiqueta]) => html`<${Chip} activo=${modo === id} onClick=${() => elegir(id)}>${etiqueta}<//>`)}
    </div>
  <//>`;
}

function Sesion({ pendientes, alCerrarSesion }) {
  const [abierta, setAbierta] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const confirmar = async () => { setOcupado(true); await alCerrarSesion(); };
  return html`<${Seccion} titulo="Cerrar sesión" ayuda="Este dispositivo dejará de tener acceso y se borrarán de él los datos de la familia.">
    <div class="ajustes__acciones"><${Boton} icono="salir" onClick=${() => setAbierta(true)}>Cerrar sesión<//></div>
    <${Hoja} abierta=${abierta} titulo="Cerrar sesión" onCerrar=${() => setAbierta(false)}
      pie=${html`<${Boton} onClick=${() => setAbierta(false)} disabled=${ocupado}>Cancelar<//>
        <${Boton} tipo="primario" onClick=${confirmar} ocupado=${ocupado} disabled=${ocupado}>Cerrar sesión<//>`}>
      <p>Tendrás que pedir un código nuevo para volver a entrar.</p>
      ${pendientes > 0 && html`<p class="ajustes__error" role="alert">${pendientes === 1
        ? 'Hay un cambio que todavía no se ha enviado y se perderá.'
        : `Hay ${pendientes} cambios que todavía no se han enviado y se perderán.`} Espera a que se sincronice si quieres conservar${pendientes === 1 ? 'lo' : 'los'}.</p>`}
    <//>
  <//>`;
}

export function Ajustes() {
  const personas = useTabla('Personas');
  const { pendientes } = useEstadoSync();
  return html`<${Cabecera} titulo="Ajustes" />
    <div class="ajustes">
      <${Persona} personas=${personas} />
      <${Dispositivos} personas=${personas} alCerrarSesion=${cerrarSesion} />
      <${Ubicacion} />
      <${AjustesCorreo} />
      <${Apariencia} />
      <${Sesion} pendientes=${pendientes} alCerrarSesion=${cerrarSesion} />
    </div>`;
}
