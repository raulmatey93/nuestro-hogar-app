import { html, useState, useEffect, useMemo } from '../vendor/standalone.module.js';
import { Boton } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Cargando, Vacio, ErrorEstado } from '../ui/states.js';
import { GraficoLineas } from '../ui/grafico-lineas.js';
import { llamar } from '../api.js';
import { useTabla, eliminar } from '../store.js';
import { hoyMadrid, relativo } from '../lib/dates.js';
import { numero } from '../lib/format.js';
import { navegar } from '../router.js';
import { useClima, MedicionHoja } from './hoy.js';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const dec = (v) => (num(v) === null ? '' : numero(Math.round(v * 10) / 10));
const ventilacion = () => globalThis.NH && globalThis.NH.ventilacion;

function useAhora() {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 60000);
    return () => clearInterval(t);
  }, []);
  return ahora;
}

// Histórico exterior: se pide al servidor (que lo guarda 3 h) y se recuerda por días en esta sesión.
const recuerdo = new Map();

function useHistorial(dias) {
  const [s, setS] = useState(() => ({ datos: recuerdo.get(dias) || null, error: null, cargando: !recuerdo.has(dias) }));
  const cargar = async () => {
    setS((p) => ({ ...p, cargando: true, error: null }));
    try {
      const datos = await llamar('clima.historial', { dias });
      recuerdo.set(dias, datos);
      setS({ datos, error: null, cargando: false });
    } catch (error) {
      setS((p) => ({ datos: p.datos, error, cargando: false }));
    }
  };
  useEffect(() => {
    setS({ datos: recuerdo.get(dias) || null, error: null, cargando: !recuerdo.has(dias) });
    cargar();
  }, [dias]);
  return { ...s, reintentar: cargar };
}

const aMs = (iso) => Date.parse(`${iso}T12:00:00Z`);

/** Humedad absoluta media por día de las mediciones de dentro. */
function interiorPorDia(lecturas, desdeIso) {
  const V = ventilacion();
  const porDia = new Map();
  for (const l of lecturas) {
    if (l.lugar !== 'interior' || num(l.temperatura) === null || num(l.humedad) === null || !l.fecha) continue;
    const dia = hoyMadrid(new Date(l.fecha));
    if (dia < desdeIso) continue;
    const ah = V.humedadAbsoluta(l.temperatura, l.humedad);
    if (ah === null) continue;
    const a = porDia.get(dia) || { suma: 0, n: 0 };
    a.suma += ah;
    a.n += 1;
    porDia.set(dia, a);
  }
  return [...porDia].map(([dia, a]) => ({ x: aMs(dia), y: Math.round((a.suma / a.n) * 10) / 10 }));
}

function resta(hoyIso, dias) {
  const d = new Date(`${hoyIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias + 1);
  return d.toISOString().slice(0, 10);
}

function Recomendacion({ r, hoyIso, ahora }) {
  const v = r.ventana;
  const dentro = r.interior;
  const hoyOManana = v && v.horas[0].slice(0, 10) === hoyIso ? 'Hoy' : 'Mañana';
  return html`<section class="bloque ventila" aria-labelledby="vent-reco">
    <div class="bloque__cabecera">
      <h2 id="vent-reco">Cuándo ventilar</h2>
      ${v && v.eficacia && html`<span class="marca">${v.eficacia}</span>`}
    </div>
    ${v ? html`
      <p class="ventila__hora num">${hoyOManana}, de ${Number(v.desde.slice(0, 2))} a ${Number(v.hasta.slice(0, 2))} h</p>
      ${v.duracion && html`<p class="ventila__tiempo">Abre las ventanas ${v.duracion.texto}</p>`}
      <p class="texto-2">${v.motivo}.</p>
    ` : html`
      <p class="ventila__hora">Ahora no conviene ventilar</p>
      <p class="texto-2">${r.nota || 'No hay horas sin lluvia ni viento fuerte en las próximas 24 h.'}</p>
    `}
    <dl class="comparativa">
      ${v && html`<div class="comparativa__fila"><dt>Fuera, a esa hora</dt>
        <dd class="num">${[num(v.tOut) === null ? null : `${dec(v.tOut)}°`, num(v.hrOut) === null ? null : `${Math.round(v.hrOut)} %`, num(v.ahOut) === null ? null : `${dec(v.ahOut)} g/m³`].filter(Boolean).join(', ')}</dd></div>`}
      <div class="comparativa__fila"><dt>Dentro</dt>
        <dd class=${dentro ? 'num' : 'tenue'}>${dentro ? [`${dec(dentro.temp)}°`, `${Math.round(dentro.hr)} %`, `${dec(dentro.ah)} g/m³`].join(', ') : 'sin medir'}</dd></div>
      ${dentro && html`<div class="comparativa__fila"><dt>Punto de rocío de dentro</dt><dd class="num">${dec(dentro.rocio)}°</dd></div>`}
      ${v && !v.tDentroSupuesta && num(v.hrAlCalentar) !== null && html`<div class="comparativa__fila"><dt>Ese aire, ya a la temperatura de dentro</dt>
        <dd class="num">${Math.round(v.hrAlCalentar)} % de humedad</dd></div>`}
      ${v && num(v.deltaAh) !== null && html`<div class="comparativa__fila"><dt>Agua que sale de casa</dt><dd class="num">${dec(v.deltaAh)} g/m³ menos</dd></div>`}
    </dl>
    ${r.deshumidificador === 'conviene' && html`<p class="nota nota--aviso"><${Icono} nombre="alerta" tam=${16} />El deshumidificador conviene: dentro hay ${Math.round(dentro.hr)} % y no hay una hora buena para ventilar en las próximas 6 h.</p>`}
    ${r.deshumidificador === 'opcional' && html`<p class="nota"><${Icono} nombre="gota" tam=${16} />Deshumidificador opcional: dentro hay ${Math.round(dentro.hr)} %; lo cómodo es entre 40 y 60 %.</p>`}
    ${!r.deshumidificador && dentro && html`<p class="nota"><${Icono} nombre="humedad" tam=${16} />Sin necesidad de deshumidificador por ahora. Lo cómodo es entre 40 y 60 %.</p>`}
    ${r.nota && v && html`<p class="tenue pequeno">${r.nota}</p>`}
    ${dentro && html`<p class="tenue pequeno">Dentro: medido ${relativo(dentro.fecha, ahora)}${dentro.confianza === 'medido' ? '' : ', puede haber cambiado'}.</p>`}
    <p class="tenue pequeno">Los umbrales son orientativos: solo se proponen horas de ${ventilacion().UMBRALES.horaDesde} a ${ventilacion().UMBRALES.horaHasta} h, y de ellas la más templada (en verano, la más fresca); se ventila si fuera hay al menos ${ventilacion().UMBRALES.deltaMin} g/m³ menos de agua que dentro, con lluvia por debajo del ${ventilacion().UMBRALES.lluviaMax} % y viento por debajo de ${ventilacion().UMBRALES.vientoMax} km/h. El deshumidificador se sugiere desde el ${ventilacion().UMBRALES.hrConviene} % de humedad dentro.</p>
  </section>`;
}

function Historico({ lecturas, hoyIso }) {
  const [dias, setDias] = useState(7);
  const h = useHistorial(dias);
  const desde = resta(hoyIso, dias);

  const interior = useMemo(() => (ventilacion() ? interiorPorDia(lecturas, desde) : []), [lecturas, desde]);
  const exterior = ((h.datos && h.datos.dias) || []).filter((d) => d.fecha >= desde).map((d) => ({ x: aMs(d.fecha), y: d.ah }));

  let cuerpo;
  if (!h.datos && h.cargando) cuerpo = html`<${Cargando} filas=${3} etiqueta="Cargando el histórico del tiempo" />`;
  else if (!h.datos && h.error) {
    cuerpo = h.error.code === 'clima_sin_ubicacion'
      ? html`<${Vacio} titulo="Falta la ubicación de casa" texto=${h.error.message} accion=${html`<a class="btn" href="#/ajustes">Ir a Ajustes</a>`} />`
      : html`<${ErrorEstado} titulo=${h.error.red ? 'Sin conexión' : 'No se ha podido cargar el histórico'}
          texto=${h.error.red ? 'El histórico de fuera aparecerá cuando vuelva la conexión.' : h.error.message} reintentar=${h.reintentar} />`;
  } else {
    const faltaInterior = interior.length < 2;
    const serie = faltaInterior
      ? [{ nombre: 'Dentro', destacada: true, puntos: interior }]
      : [{ nombre: 'Dentro', destacada: true, puntos: interior }, { nombre: 'Fuera', puntos: exterior }];
    const resumen = `Humedad absoluta diaria en g/m³ de los últimos ${dias} días. Dentro: ${interior.length} días con medición. Fuera: ${exterior.length} días.`;
    cuerpo = html`
      <${GraficoLineas} titulo="Humedad absoluta, interior frente a exterior" series=${serie} formato=${dec} unidad="g/m³"
        resumen=${resumen} minPuntos=${2}
        vacio=${{ titulo: 'Faltan mediciones de dentro',
          texto: `Solo hay ${interior.length === 1 ? 'un día' : 'ningún día'} con medición de dentro en estos ${dias} días. Apunta la humedad en al menos dos días distintos y aparecerá la línea de dentro junto a la de fuera.` }} />
      ${h.error && html`<p class="nota" role="status"><${Icono} nombre=${h.error.red ? 'sin-conexion' : 'reloj'} tam=${16} />No se ha podido actualizar el histórico de fuera; se muestra el último guardado.</p>`}
      ${h.datos && h.datos.obsoleto && html`<p class="nota" role="status"><${Icono} nombre="reloj" tam=${16} />El servicio del tiempo no responde: histórico de ${relativo(h.datos.actualizado)}.</p>`}`;
  }

  return html`<section class="bloque" aria-labelledby="vent-hist">
    <div class="bloque__cabecera">
      <h2 id="vent-hist">Dentro frente a fuera</h2>
      <div class="chips" role="group" aria-label="Periodo">
        ${[7, 30].map((n) => html`<button type="button" class="chip" aria-pressed=${dias === n ? 'true' : 'false'} onClick=${() => setDias(n)}>${n} días</button>`)}
      </div>
    </div>
    <p class="texto-2">Si dentro hay más agua en el aire que fuera, ventilar seca la casa. Compara la humedad absoluta (g/m³), no el porcentaje.</p>
    ${cuerpo}
  </section>`;
}

function Mediciones({ lecturas, ahora, onNueva }) {
  const [borrando, setBorrando] = useState(null);
  const lista = useMemo(() => lecturas.filter((l) => l.lugar === 'interior' && l.fecha)
    .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), [lecturas]);
  const [todas, setTodas] = useState(false);
  const visibles = todas ? lista : lista.slice(0, 8);
  return html`<section class="bloque" aria-labelledby="vent-lista">
    <div class="bloque__cabecera">
      <h2 id="vent-lista">Mediciones de dentro</h2>
      <${Boton} tipo="texto" icono="plus" onClick=${onNueva}>Nueva<//>
    </div>
    ${lista.length === 0 ? html`<${Vacio} titulo="Aún no has apuntado ninguna medición"
        texto="Lee el higrómetro de casa y apunta la temperatura y la humedad: con ellas se compara dentro y fuera."
        accion=${html`<${Boton} tipo="primario" icono="gota" onClick=${onNueva}>Apuntar humedad de dentro<//>`} />` : html`
      <ul class="filas">
        ${visibles.map((l) => html`<li>
          <div class="fila">
            <span class="fila__principal">
              <span class="fila__titulo num">${dec(l.temperatura)}°, ${Math.round(l.humedad)} % de humedad</span>
              <span class="fila__meta num">${dec((ventilacion().humedadAbsoluta(l.temperatura, l.humedad)))} g/m³, ${relativo(l.fecha, ahora)}${l.origen === 'sensor' ? ', sensor' : ''}</span>
            </span>
            ${borrando === l.id ? html`
              <${Boton} tipo="texto" onClick=${() => setBorrando(null)}>Cancelar<//>
              <${Boton} onClick=${() => { eliminar('Lecturas', l.id); setBorrando(null); }}>Borrar<//>` : html`
              <${Boton} tipo="texto" icono="basura" etiqueta=${`Borrar la medición de ${relativo(l.fecha, ahora)}`} onClick=${() => setBorrando(l.id)} />`}
          </div>
        </li>`)}
      </ul>
      ${lista.length > 8 && html`<${Boton} tipo="texto" onClick=${() => setTodas(!todas)}>${todas ? 'Ver menos' : `Ver las ${lista.length}`}<//>`}`}
  </section>`;
}

/** Casa › Ventilación. `?nuevo=1` abre el alta de una medición. */
export function VentilacionCasa({ query }) {
  const ahora = useAhora();
  const hoyIso = hoyMadrid(ahora);
  const clima = useClima(hoyIso, ahora);
  const lecturas = useTabla('Lecturas');
  const [medir, setMedir] = useState(false);

  useEffect(() => {
    if (query && query.get('nuevo')) {
      setMedir(true);
      navegar('/casa', { reemplazar: true });
    }
  }, [query && query.toString()]);

  if (!ventilacion()) return null;

  const mes = Number(hoyIso.slice(5, 7));
  const r = clima.datos ? ventilacion().recomendar({ horas: clima.datos.horas, lecturas, ahoraMs: ahora.getTime(), mes }) : null;
  const nueva = () => setMedir(true);

  let reco;
  if (r) reco = html`<${Recomendacion} r=${r} hoyIso=${hoyIso} ahora=${ahora} />`;
  else if (clima.cargando) reco = html`<${Cargando} filas=${3} etiqueta="Cargando la previsión" />`;
  else if (clima.error && clima.error.code === 'clima_sin_ubicacion') {
    reco = html`<${Vacio} titulo="Falta la ubicación de casa" texto=${clima.error.message}
      accion=${html`<a class="btn" href="#/ajustes">Ir a Ajustes</a>`} />`;
  } else {
    reco = html`<${ErrorEstado} titulo=${clima.error && clima.error.red ? 'Sin conexión' : 'No se ha podido cargar la previsión'}
      texto=${clima.error && clima.error.red ? 'La recomendación aparecerá cuando vuelva la conexión.' : clima.error && clima.error.message}
      reintentar=${clima.reintentar} />`;
  }

  const ultima = r ? r.interior : null;
  return html`<div class="casa-ventilacion">
    ${reco}
    <${Historico} lecturas=${lecturas} hoyIso=${hoyIso} />
    <${Mediciones} lecturas=${lecturas} ahora=${ahora} onNueva=${nueva} />
    <${MedicionHoja} abierta=${medir} onCerrar=${() => setMedir(false)} ultima=${ultima} />
  </div>`;
}
