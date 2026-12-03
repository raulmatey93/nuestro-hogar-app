import { html, useState, useEffect } from '../vendor/standalone.module.js';
import { Cabecera } from '../ui/shell.js';
import { Boton } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Vacio } from '../ui/states.js';
import { hoyMadrid, fechaCorta } from '../lib/dates.js';
import { navegar } from '../router.js';
import { usePiscina, piscinaNH, dec, textoDias } from './piscina-datos.js';
import { LecturaHoja, ListaLecturas } from './piscina-lecturas.js';
import { OperacionHoja, ListaOperaciones } from './piscina-operaciones.js';
import { Graficos } from './piscina-graficos.js';
import { Productos } from './piscina-productos.js';
import { AjustesPiscina } from './piscina-ajustes.js';

const PESTANAS = [
  { id: 'estado', etiqueta: 'Estado' },
  { id: 'lecturas', etiqueta: 'Lecturas' },
  { id: 'graficos', etiqueta: 'Gráficos' },
  { id: 'operaciones', etiqueta: 'Operaciones' },
  { id: 'productos', etiqueta: 'Productos' },
];

const MARCA = { ok: 'dentro del rango', bajo: 'bajo', alto: 'alto' };

function useAhora() {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 60000);
    return () => clearInterval(t);
  }, []);
  return ahora;
}

function rango(p) {
  if (p.min === null && p.max === null) return null;
  const u = p.unidad ? ` ${p.unidad}` : '';
  if (p.min !== null && p.max !== null) return `${dec(p.min)} a ${dec(p.max)}${u}`;
  return p.min !== null ? `desde ${dec(p.min)}${u}` : `hasta ${dec(p.max)}${u}`;
}

function textoProxima(e) {
  const pr = e.proxima;
  if (e.ultimaFecha === null) return 'Aún no hay lecturas: apunta la primera.';
  if (pr.toca) return 'Toca medir el agua.';
  const [min, max] = pr.intervalo;
  const hoyDias = e.diasDesdeUltima;
  if (e.modo === 'invierno') return `En invierno basta una vez por semana: la próxima, ${fechaCorta(pr.hasta)}.`;
  return hoyDias >= min ? `Ya puedes medir; lo ideal es antes del ${fechaCorta(pr.hasta)}.` : `En temporada, cada ${min} o ${max} días: a partir del ${fechaCorta(pr.desde)}.`;
}

function Estado({ datos, hoyIso, onNueva, onAjustes }) {
  const { estado: e, ajustes, hayAjustes } = datos;
  const P = piscinaNH();
  const avisos = P.avisos({ PiscinaLecturas: datos.lecturas, PiscinaOperaciones: datos.operaciones }, { hoy: hoyIso, ajustes: { piscina: ajustes } });

  if (e.ultimaFecha === null) {
    return html`<${Vacio} titulo="Aún no hay lecturas de la piscina"
      texto=${`Apunta el cloro, el pH y la presión del filtro. ${hayAjustes ? '' : 'Antes puedes revisar el volumen, los rangos y la temporada en los ajustes.'}`}
      accion=${html`<div class="formulario__acciones">
        <${Boton} tipo="primario" icono="plus" onClick=${onNueva}>Apuntar una lectura<//>
        <${Boton} icono="ajustes" onClick=${onAjustes}>Ajustes de la piscina<//></div>`} />`;
  }

  const pr = e.presion;
  return html`<div class="piscina-estado">
    ${avisos.map((a) => html`<p class="nota nota--aviso" role="status"><${Icono} nombre="alerta" tam=${16} /><span><strong>${a.titulo}.</strong> ${a.texto}</span></p>`)}
    <section class="bloque" aria-labelledby="pis-ahora">
      <div class="bloque__cabecera">
        <h2 id="pis-ahora">Última lectura ${textoDias(e.diasDesdeUltima)}</h2>
        <span class="marca">${e.modo === 'temporada' ? 'temporada de baño' : 'invierno'}</span>
      </div>
      <p class=${'texto-2' + (e.proxima.toca ? ' piscina-toca' : '')}>${textoProxima(e)}</p>
      <ul class="filas">
        ${e.parametros.filter((p) => p.clave !== 'presion' && p.estado !== 'sinDato').map((p) => html`<li>
          <div class="fila">
            <span class="fila__principal">
              <span class="fila__titulo">${p.etiqueta}</span>
              <span class="fila__meta">${rango(p) ? `Objetivo ${rango(p)}` : (p.clave === 'tempAgua' ? '' : 'Sin rango objetivo')}</span>
            </span>
            <span class="piscina-valor num">${dec(p.valor)}${p.unidad && p.estado !== 'sinRango' ? ` ${p.unidad}` : ''}${p.clave === 'tempAgua' ? ' °C' : ''}</span>
            ${(p.estado === 'bajo' || p.estado === 'alto' || (p.estado === 'ok' && rango(p))) && html`<span class=${p.estado === 'ok' ? 'marca' : 'marca-urgente'}>${MARCA[p.estado]}</span>`}
          </div>
        </li>`)}
        ${pr && html`<li>
          <div class="fila">
            <span class="fila__principal">
              <span class="fila__titulo">Presión del filtro</span>
              <span class="fila__meta">Referencia ${dec(pr.referencia.valor)} bar${pr.referencia.origen === 'lavado' ? `, ${pr.referencia.texto.toLowerCase()}${pr.referencia.desde ? ` (${fechaCorta(pr.referencia.desde, hoyIso)})` : ''}` : ''}</span>
            </span>
            <span class="piscina-valor num">${dec(pr.valor)} bar</span>
            <span class=${pr.nivel === 'normal' ? 'marca' : 'marca-urgente'}>${pr.nivel === 'normal' ? 'normal' : pr.nivel === 'atento' ? `atento, +${dec(pr.diferencia)}` : `revisar filtro, +${dec(pr.diferencia)}`}</span>
          </div>
        </li>`}
      </ul>
      ${e.fuera.length > 0 && html`<p class="nota"><${Icono} nombre="info" tam=${16} /><span>Fuera de rango: ${e.fuera.map((p) => `${p.etiqueta.toLowerCase()} (${MARCA[p.estado]})`).join(', ')}. Mira la calculadora de dosis en Productos.</span></p>`}
      <p class="tenue pequeno">Los rangos y los umbrales de presión son orientativos. Las fuentes de los rangos están en Gráficos y en los ajustes.</p>
      <div class="bloque__pie">
        <${Boton} tipo="texto" icono="ajustes" onClick=${onAjustes}>Ajustes de la piscina<//>
        <${Boton} tipo="primario" icono="plus" onClick=${onNueva}>Apuntar lectura<//>
      </div>
    </section>
  </div>`;
}

/** Piscina. `?nuevo=1` abre el alta de una lectura. */
export function Piscina({ query }) {
  const ahora = useAhora();
  const hoyIso = hoyMadrid(ahora);
  const datos = usePiscina(hoyIso);
  const [pestana, setPestana] = useState('estado');
  const [lectura, setLectura] = useState(false);
  const [operacion, setOperacion] = useState(false);
  const [ajustesAbiertos, setAjustesAbiertos] = useState(false);

  useEffect(() => {
    if (query && query.get('nuevo')) {
      setLectura(true);
      navegar('/piscina', { reemplazar: true });
    }
  }, [query && query.toString()]);

  if (!piscinaNH()) return null;
  const e = datos.estado;

  let cuerpo;
  if (pestana === 'estado') cuerpo = html`<${Estado} datos=${datos} hoyIso=${hoyIso} onNueva=${() => setLectura(true)} onAjustes=${() => setAjustesAbiertos(true)} />`;
  else if (pestana === 'lecturas') {
    cuerpo = html`<section class="bloque" aria-labelledby="pis-lecs">
      <div class="bloque__cabecera"><h2 id="pis-lecs">Lecturas</h2><${Boton} tipo="texto" icono="plus" onClick=${() => setLectura(true)}>Nueva<//></div>
      <${ListaLecturas} lecturas=${datos.lecturas} ahora=${ahora} onNueva=${() => setLectura(true)} />
    </section>`;
  } else if (pestana === 'graficos') cuerpo = html`<${Graficos} lecturas=${datos.lecturas} ajustes=${datos.ajustes} estado=${e} />`;
  else if (pestana === 'operaciones') {
    cuerpo = html`<section class="bloque" aria-labelledby="pis-ops">
      <div class="bloque__cabecera"><h2 id="pis-ops">Operaciones</h2><${Boton} tipo="texto" icono="plus" onClick=${() => setOperacion(true)}>Nueva<//></div>
      <${ListaOperaciones} operaciones=${datos.operaciones} productos=${datos.productos} ahora=${ahora} onNueva=${() => setOperacion(true)} />
    </section>`;
  } else cuerpo = html`<${Productos} productos=${datos.productos} ajustes=${datos.ajustes} estado=${e} />`;

  return html`
    <${Cabecera} titulo="Piscina" />
    <nav class="pestanas piscina-pestanas" aria-label="Piscina">
      ${PESTANAS.map((p) => html`<button type="button" class="pestana" aria-current=${pestana === p.id ? 'page' : null} onClick=${() => setPestana(p.id)}>${p.etiqueta}</button>`)}
    </nav>
    ${cuerpo}
    <${LecturaHoja} abierta=${lectura} onCerrar=${() => setLectura(false)} ultima=${e.ultima} />
    <${OperacionHoja} abierta=${operacion} onCerrar=${() => setOperacion(false)} productos=${datos.productos} referenciaActual=${e.referencia.valor} />
    <${AjustesPiscina} abierta=${ajustesAbiertos} onCerrar=${() => setAjustesAbiertos(false)} ajustes=${datos.ajustes} />`;
}
