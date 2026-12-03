// F8 · secciones de Ajustes: correo (remitentes, revisión), resumen semanal y copias de seguridad.
import { html, useState, useEffect, useCallback } from '../vendor/standalone.module.js';
import { Boton, Campo, Interruptor, Chip } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { Cargando, ErrorEstado } from '../ui/states.js';
import { llamar } from '../api.js';
import { useTabla, cambiar } from '../store.js';
import { relativo, fechaLarga } from '../lib/dates.js';

const TIPOS = [
  { id: 'pedido', nombre: 'Pedidos' },
  { id: 'gasolina', nombre: 'Gasolina' },
  { id: 'factura', nombre: 'Facturas' },
  { id: 'cita', nombre: 'Citas' },
];
const nombreTipo = (t) => (TIPOS.find((x) => x.id === t) || { nombre: 'Correo' }).nombre;

function Seccion({ titulo, ayuda, children }) {
  return html`<section class="ajustes__seccion">
    <div class="ajustes__titulo"><h2>${titulo}</h2>${ayuda && html`<p class="texto-2">${ayuda}</p>`}</div>
    ${children}
  </section>`;
}

function textoError(err) {
  if (err && err.red) return 'Sin conexión. Inténtalo cuando vuelva la red.';
  return (err && err.message) || 'No se ha podido completar la acción.';
}

/** Deja solo el dominio: sin esquema, sin «usuario@», sin ruta, en minúsculas. '' si no es válido. */
export function limpiarDominio(texto) {
  let d = String(texto || '').trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, '');
  if (d.includes('@')) d = d.slice(d.lastIndexOf('@') + 1);
  d = d.split(/[/?#\s]/)[0].replace(/^www\./, '').replace(/\.$/, '');
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d) ? d : '';
}

function leerConfig(filas) {
  const fila = filas.find((f) => f.id === 'correo');
  let valor = fila ? fila.valor : null;
  if (typeof valor === 'string') { try { valor = JSON.parse(valor); } catch { valor = null; } }
  const crudo = valor && typeof valor === 'object' && !Array.isArray(valor) ? valor : {};
  return {
    crudo,
    remitentes: Array.isArray(crudo.remitentes) ? crudo.remitentes.filter((r) => r && r.dominio) : [],
    amazonActivo: !(crudo.amazon && crudo.amazon.activo === false),
    petroprixActivo: !(crudo.petroprix && crudo.petroprix.activo === false),
    resumenActivo: !(crudo.resumen && crudo.resumen.activo === false),
    copiasActivas: !(crudo.copias && crudo.copias.activo === false),
  };
}

/** Frase con lo que ha hecho una revisión del correo. */
function frase(r) {
  if (!r || !r.leidos) return 'No había correos nuevos.';
  const partes = [];
  const cuenta = (n, uno, varios) => { if (n) partes.push(`${n} ${n === 1 ? uno : varios}`); };
  cuenta(r.pedidos, 'pedido', 'pedidos');
  cuenta(r.facturas, 'factura', 'facturas');
  cuenta(r.citas, 'cita sugerida', 'citas sugeridas');
  cuenta(r.repostajes, 'repostaje', 'repostajes');
  cuenta(r.revisar, 'para revisar', 'para revisar');
  cuenta(r.repetidos, 'repetido', 'repetidos');
  cuenta(r.rechazados, 'rechazado', 'rechazados');
  cuenta(r.fallos, 'con fallo', 'con fallo');
  const leidos = `${r.leidos} ${r.leidos === 1 ? 'correo leído' : 'correos leídos'}`;
  return partes.length ? `${leidos}: ${partes.join(', ')}.` : `${leidos}, sin nada que guardar.`;
}

function Remitentes({ cfg }) {
  const servicios = useTabla('Servicios');
  const [abierta, setAbierta] = useState(false);
  const [quitar, setQuitar] = useState(null);
  const [dominio, setDominio] = useState('');
  const [tipo, setTipo] = useState('pedido');
  const [tienda, setTienda] = useState('');
  const [servicioId, setServicioId] = useState('');
  const [error, setError] = useState('');

  const guardar = (lista) => cambiar('Ajustes', 'correo', { valor: { ...cfg.crudo, remitentes: lista } });
  const abrir = () => { setDominio(''); setTipo('pedido'); setTienda(''); setServicioId(''); setError(''); setAbierta(true); };

  const anadir = () => {
    const d = limpiarDominio(dominio);
    if (!d) { setError('Escribe un dominio válido, por ejemplo tienda.example.com.'); return; }
    if (cfg.remitentes.some((r) => r.dominio === d)) { setError('Ese dominio ya está en la lista.'); return; }
    const nuevo = { dominio: d, tipo };
    if (tipo === 'pedido' && tienda.trim()) nuevo.tienda = tienda.trim();
    if (tipo === 'factura' && servicioId) nuevo.servicioId = servicioId;
    guardar([...cfg.remitentes, nuevo]);
    setAbierta(false);
  };

  const confirmarQuitar = () => {
    guardar(cfg.remitentes.filter((r) => r.dominio !== quitar.dominio));
    setQuitar(null);
  };

  const detalle = (r) => {
    if (r.tipo === 'factura') {
      const s = servicios.find((x) => x.id === r.servicioId);
      return s ? `${nombreTipo(r.tipo)} de ${s.nombre}` : nombreTipo(r.tipo);
    }
    if (r.tipo === 'pedido' && r.tienda) return `${nombreTipo(r.tipo)} de ${r.tienda}`;
    return nombreTipo(r.tipo);
  };

  return html`<div>
    ${cfg.remitentes.length === 0
      ? html`<p class="texto-2">Aparte de Amazon y Petroprix, no hay remitentes. Añade el dominio de otra tienda o de un servicio para que se lea su correo.</p>`
      : html`<ul class="filas">${cfg.remitentes.map((r) => html`<li class="fila" key=${r.dominio}>
          <div class="fila__principal">
            <span class="fila__titulo">${r.dominio}</span>
            <span class="fila__meta">${detalle(r)}</span>
          </div>
          <${Boton} tipo="texto" icono="basura" etiqueta=${'Quitar ' + r.dominio} onClick=${() => setQuitar(r)} />
        </li>`)}</ul>`}
    <div class="ajustes__acciones"><${Boton} icono="plus" onClick=${abrir}>Añadir remitente<//></div>

    <${Hoja} abierta=${abierta} titulo="Añadir remitente" onCerrar=${() => setAbierta(false)}
      pie=${html`<${Boton} tipo="primario" onClick=${anadir}>Añadir<//>`}>
      <${Campo} etiqueta="Dominio del remitente" value=${dominio} placeholder="tienda.example.com"
        autocapitalize="none" autocomplete="off" inputmode="url" error=${error}
        onInput=${(e) => { setDominio(e.currentTarget.value); setError(''); }} />
      <div class="campo">
        <span class="campo__etiqueta">Tipo de correo</span>
        <div class="chips" role="group" aria-label="Tipo de correo">
          ${TIPOS.map((t) => html`<${Chip} key=${t.id} activo=${tipo === t.id} onClick=${() => setTipo(t.id)}>${t.nombre}<//>`)}
        </div>
      </div>
      ${tipo === 'pedido' && html`<${Campo} etiqueta="Nombre de la tienda (opcional)" value=${tienda}
        onInput=${(e) => setTienda(e.currentTarget.value)} />`}
      ${tipo === 'factura' && html`<div class="campo">
        <label class="campo__etiqueta" for="correo-servicio">Servicio al que pertenece</label>
        <select id="correo-servicio" class="campo__control" value=${servicioId}
          onChange=${(e) => setServicioId(e.currentTarget.value)}>
          <option value="">Sin elegir</option>
          ${servicios.map((s) => html`<option key=${s.id} value=${s.id}>${s.nombre}</option>`)}
        </select>
      </div>`}
    <//>

    <${Hoja} abierta=${!!quitar} titulo="Quitar remitente" onCerrar=${() => setQuitar(null)}
      pie=${html`<${Boton} tipo="primario" onClick=${confirmarQuitar}>Quitar<//>`}>
      <p>${quitar ? `Se dejará de leer el correo de ${quitar.dominio}. Lo ya guardado se mantiene.` : ''}</p>
    <//>
  </div>`;
}

function Estado({ estado, recargar }) {
  const [fallo, setFallo] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [avisoCita, setAvisoCita] = useState({});

  const descartar = async (id, confirmada) => {
    setOcupado(id); setFallo('');
    try { await llamar('correo.descartar', confirmada ? { id, confirmada: true } : { id }); await recargar(); }
    catch (err) { setFallo(textoError(err)); }
    setOcupado('');
  };

  const anadirCita = async (c) => {
    setOcupado(c.id); setFallo('');
    try {
      const A = globalThis.NH.agenda;
      const inicio = c.hora ? `${c.fecha}T${c.hora}` : c.fecha;
      const fin = c.hora ? A.msALocal(A.localAMs(inicio) + 3600000) : c.fecha;
      await llamar('agenda.crear', {
        evento: { titulo: c.titulo, inicio, fin, todoElDia: !c.hora, notas: 'Sugerida desde un correo.' },
      });
    } catch (err) {
      setAvisoCita((a) => ({ ...a, [c.id]: err && err.code === 'accion_desconocida'
        ? 'La agenda todavía no está disponible en el servidor. Puedes descartar la sugerencia.'
        : textoError(err) }));
      setOcupado('');
      return;
    }
    await descartar(c.id, true);
  };

  const registro = estado.registro && estado.registro[0];
  return html`<div class="correo__estado">
    <p class="texto-2">${estado.ultimaEjecucion && estado.ultimaEjecucion.fecha ? `Última revisión: ${relativo(estado.ultimaEjecucion.fecha)}.` : 'Todavía no se ha revisado el correo.'}</p>
    ${registro && html`<p class=${registro.tipo === 'error' ? 'ajustes__error' : 'texto-2'}>${registro.texto || ''}</p>`}
    ${fallo && html`<p class="ajustes__error" role="alert">${fallo}</p>`}

    <h3 class="correo__sub">Para revisar</h3>
    ${estado.totalRevisar === 0
      ? html`<p class="texto-2">No hay correos esperando revisión.</p>`
      : html`<p class="texto-2">${estado.totalRevisar === 1 ? '1 correo espera' : `${estado.totalRevisar} correos esperan`} revisión.</p>
        <ul class="filas">${estado.revisar.map((r) => html`<li class="fila" key=${r.id}>
          <div class="fila__principal">
            <span class="fila__titulo">${r.asunto || 'Sin asunto'}</span>
            <span class="fila__meta">${r.motivo || 'No se ha podido leer con seguridad.'}</span>
            ${r.enlace && html`<a class="correo__enlace" href=${r.enlace} target="_blank" rel="noopener noreferrer">
              Abrir el correo <${Icono} nombre="externo" tam=${16} /></a>`}
          </div>
          <${Boton} tipo="texto" ocupado=${ocupado === r.id} disabled=${ocupado === r.id}
            onClick=${() => descartar(r.id)}>Descartar<//>
        </li>`)}</ul>`}

    ${estado.rechazados > 0 && html`<p class="texto-2">${estado.rechazados === 1
      ? '1 correo se ha rechazado porque no se pudo comprobar el remitente.'
      : `${estado.rechazados} correos se han rechazado porque no se pudo comprobar el remitente.`}</p>`}

    ${estado.sugerencias.length > 0 && html`<h3 class="correo__sub">Citas sugeridas</h3>
      <ul class="filas">${estado.sugerencias.map((c) => html`<li class="fila" key=${c.id}>
        <div class="fila__principal">
          <span class="fila__titulo">${c.titulo}</span>
          <span class="fila__meta">${fechaLarga(c.fecha)}${c.hora ? ` a las ${c.hora}` : ''}</span>
          ${avisoCita[c.id] && html`<span class="ajustes__error" role="alert">${avisoCita[c.id]}</span>`}
          ${c.enlace && html`<a class="correo__enlace" href=${c.enlace} target="_blank" rel="noopener noreferrer">
            Abrir el correo <${Icono} nombre="externo" tam=${16} /></a>`}
        </div>
        <div class="correo__acciones">
          <${Boton} tipo="secundario" ocupado=${ocupado === c.id} disabled=${ocupado === c.id}
            onClick=${() => anadirCita(c)}>Añadir a la agenda<//>
          <${Boton} tipo="texto" disabled=${ocupado === c.id} onClick=${() => descartar(c.id)}>Descartar<//>
        </div>
      </li>`)}</ul>`}
  </div>`;
}

function Correo() {
  const ajustes = useTabla('Ajustes');
  const cfg = leerConfig(ajustes);
  const [est, setEst] = useState({ cargando: true, datos: null, error: '' });
  const [revisando, setRevisando] = useState(false);
  const [resultado, setResultado] = useState({ texto: '', error: false });

  const cargar = useCallback(async () => {
    try { setEst({ cargando: false, datos: await llamar('correo.estado'), error: '' }); }
    catch (err) { setEst({ cargando: false, datos: null, error: textoError(err) }); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const revisar = async () => {
    setRevisando(true); setResultado({ texto: '', error: false });
    try {
      const r = await llamar('correo.revisar', {}, { tiempoMaxMs: 120000 });
      setResultado({ texto: frase(r), error: false });
      await cargar();
    } catch (err) { setResultado({ texto: textoError(err), error: true }); }
    setRevisando(false);
  };

  return html`<${Seccion} titulo="Correo"
    ayuda="Solo se lee: la app nunca envía ni borra correos. De cada mensaje se guardan únicamente los datos extraídos.">
    <${Interruptor} etiqueta="Leer los pedidos de Amazon" marcado=${cfg.amazonActivo}
      onCambio=${(v) => cambiar('Ajustes', 'correo', { valor: { ...cfg.crudo, amazon: { ...(cfg.crudo.amazon || {}), activo: v } } })} />
    <p class="texto-2">Amazon no hace falta añadirlo: de sus correos salen los pedidos, lo que cuestan y cuándo llegan. La publicidad se ignora.</p>
    <${Interruptor} etiqueta="Leer los tickets de Petroprix" marcado=${cfg.petroprixActivo}
      onCambio=${(v) => cambiar('Ajustes', 'correo', { valor: { ...cfg.crudo, petroprix: { ...(cfg.crudo.petroprix || {}), activo: v } } })} />
    <p class="texto-2">Los tickets de Petroprix que lleguen por correo se apuntan solos en Gasolina.</p>
    <${Remitentes} cfg=${cfg} />
    <div class="ajustes__acciones">
      <${Boton} icono="correo" ocupado=${revisando} disabled=${revisando} onClick=${revisar}>Revisar el correo ahora<//>
    </div>
    ${resultado.texto && html`<p class=${resultado.error ? 'ajustes__error' : 'correo__resultado'} role=${resultado.error ? 'alert' : 'status'}>${resultado.texto}</p>`}
    ${est.cargando && html`<${Cargando} filas=${2} />`}
    ${est.error && html`<${ErrorEstado} titulo="No se ha podido leer el estado del correo" texto=${est.error} reintentar=${cargar} />`}
    ${est.datos && html`<${Estado} estado=${est.datos} recargar=${cargar} />`}
    <p class="nota"><${Icono} nombre="info" tam=${18} />
      <span>Para que se lea también el correo de la otra persona, en su Gmail se crea un filtro que reenvíe a esta cuenta los mensajes de esos remitentes. Si tras reenviar deja de validarse la firma del remitente, los mensajes aparecen como rechazados y hará falta una segunda copia del script en esa cuenta.</span>
    </p>
  <//>`;
}

function Resumen({ cfg }) {
  const [ocupado, setOcupado] = useState(false);
  const [res, setRes] = useState({ texto: '', error: false });
  const cambiarActivo = (v) => cambiar('Ajustes', 'correo', { valor: { ...cfg.crudo, resumen: { ...(cfg.crudo.resumen || {}), activo: v } } });
  const enviar = async () => {
    setOcupado(true); setRes({ texto: '', error: false });
    try { await llamar('resumen.enviar'); setRes({ texto: 'Resumen enviado a tu correo.', error: false }); }
    catch (err) { setRes({ texto: textoError(err), error: true }); }
    setOcupado(false);
  };
  return html`<${Seccion} titulo="Resumen semanal" ayuda="Cada domingo llega a cada persona un correo con lo importante de la semana.">
    <${Interruptor} etiqueta="Enviar el resumen cada domingo" marcado=${cfg.resumenActivo} onCambio=${cambiarActivo} />
    <div class="ajustes__acciones"><${Boton} icono="correo" ocupado=${ocupado} disabled=${ocupado} onClick=${enviar}>Enviarme el resumen ahora<//></div>
    ${res.texto && html`<p class=${res.error ? 'ajustes__error' : 'correo__resultado'} role=${res.error ? 'alert' : 'status'}>${res.texto}</p>`}
  <//>`;
}

function tamano(bytes) {
  const n = Number(bytes) || 0;
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

function Copias({ cfg }) {
  const [lista, setLista] = useState({ cargando: true, copias: [], error: '' });
  const [ocupado, setOcupado] = useState(false);
  const [res, setRes] = useState({ texto: '', error: false });

  const cargar = useCallback(async () => {
    try {
      const r = await llamar('copias.listar');
      setLista({ cargando: false, copias: Array.isArray(r) ? r : (r && r.copias) || [], error: '' });
    } catch (err) { setLista({ cargando: false, copias: [], error: textoError(err) }); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const cambiarActivo = (v) => cambiar('Ajustes', 'correo', { valor: { ...cfg.crudo, copias: { ...(cfg.crudo.copias || {}), activo: v } } });
  const hacer = async () => {
    setOcupado(true); setRes({ texto: '', error: false });
    try { await llamar('copias.hacer', {}, { tiempoMaxMs: 120000 }); setRes({ texto: 'Copia hecha.', error: false }); await cargar(); }
    catch (err) { setRes({ texto: textoError(err), error: true }); }
    setOcupado(false);
  };

  return html`<${Seccion} titulo="Copias de seguridad"
    ayuda="Cada domingo se guarda una copia de los datos en Drive. Se conservan las 8 más recientes.">
    <${Interruptor} etiqueta="Hacer una copia cada domingo" marcado=${cfg.copiasActivas} onCambio=${cambiarActivo} />
    <div class="ajustes__acciones"><${Boton} icono="copia" ocupado=${ocupado} disabled=${ocupado} onClick=${hacer}>Hacer una copia ahora<//></div>
    ${res.texto && html`<p class=${res.error ? 'ajustes__error' : 'correo__resultado'} role=${res.error ? 'alert' : 'status'}>${res.texto}</p>`}
    ${lista.cargando && html`<${Cargando} filas=${2} />`}
    ${lista.error && html`<${ErrorEstado} titulo="No se han podido listar las copias" texto=${lista.error} reintentar=${cargar} />`}
    ${!lista.cargando && !lista.error && (lista.copias.length === 0
      ? html`<p class="texto-2">Todavía no hay copias.</p>`
      : html`<ul class="filas">${lista.copias.map((c) => html`<li class="fila" key=${c.id || c.nombre}>
          <div class="fila__principal">
            <span class="fila__titulo">${relativo(c.creada) || c.nombre}</span>
            <span class="fila__meta">${tamano(c.tamano)}</span>
          </div>
        </li>`)}</ul>`)}
  <//>`;
}

export function AjustesCorreo() {
  const cfg = leerConfig(useTabla('Ajustes'));
  return html`<${Correo} /><${Resumen} cfg=${cfg} /><${Copias} cfg=${cfg} />`;
}
