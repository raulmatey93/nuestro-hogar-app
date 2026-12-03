import { html } from '../vendor/standalone.module.js';
import { hoyMadrid, fechaLarga } from '../lib/dates.js';

// La franja de hoy: una regla de 7 a 23 h con la temperatura (filete), la lluvia
// probable (trazo bajo), la hora actual y las marcas del día (ventilar, citas, entregas).
export const DESDE = 7;
export const HASTA = 23;
export const UMBRAL_LLUVIA = 30; // % de probabilidad
const TRAMO = HASTA - DESDE;
const ETIQUETAS = [7, 10, 13, 16, 19, 22];
const Y_ARRIBA = 24;
const Y_ABAJO = 70;
const Y_LLUVIA = 95;

const NOMBRES_MARCA = { ventilar: 'Ventilar', evento: 'Cita', entrega: 'Entrega' };

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pct = (h) => ((Math.min(HASTA, Math.max(DESDE, h)) - DESDE) / TRAMO) * 100;
const grados = (t) => `${Math.round(t)}°`;
const horaTexto = (h) => {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return mm ? `${hh}:${String(mm).padStart(2, '0')}` : String(hh);
};

function enumerar(partes) {
  if (partes.length < 2) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

/** Hora decimal en Madrid (14,5 = 14:30). */
export function horaDecimal(ahora = new Date()) {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(ahora);
  const v = (tipo) => Number(p.find((x) => x.type === tipo).value);
  return (v('hour') % 24) + v('minute') / 60;
}

const diaSiguiente = (iso) => new Date(Date.parse(`${iso}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);

/**
 * El día que enseña la franja: hoy hasta las 23 h; a partir de ahí, mañana, porque lo de hoy ya ha pasado.
 * → { iso, manana, etiqueta: 'Hoy' | 'Mañana, viernes 4' }
 */
export function diaFranja(ahora = new Date()) {
  const hoy = hoyMadrid(ahora);
  if (horaDecimal(ahora) < HASTA) return { iso: hoy, manana: false, etiqueta: 'Hoy' };
  const iso = diaSiguiente(hoy);
  return { iso, manana: true, etiqueta: `Mañana, ${fechaLarga(iso).split(' de ')[0]}` };
}

/** Temperatura a la hora `h` (decimal), entre las dos horas de al lado. Sin alguna de las dos, null: no se inventa. */
export function tempEn(puntos, h) {
  const a = (puntos || []).find((p) => p.h === Math.floor(h));
  if (!a || a.temp === null) return null;
  if (h === a.h) return a.temp;
  const b = puntos.find((p) => p.h === a.h + 1);
  if (!b || b.temp === null) return null;
  return a.temp + (b.temp - a.temp) * (h - a.h);
}

/** 'YYYY-MM-DDTHH:MM' en hora de casa → hora decimal. */
const horaDe = (iso) => Number(iso.slice(11, 13)) + (Number(iso.slice(14, 16)) || 0) / 60;

/**
 * Lo que la franja dibuja y cuenta a partir de las horas de `clima.hoy`. Puro.
 * Solo usa los datos que llegan: una hora sin temperatura no se rellena.
 */
export function leerFranja(horas, hoyIso) {
  const puntos = (Array.isArray(horas) ? horas : [])
    .filter((x) => x && typeof x.hora === 'string' && x.hora.slice(0, 10) === hoyIso)
    .map((x) => ({ h: Number(x.hora.slice(11, 13)), temp: num(x.temp), prob: num(x.lluviaProb) }))
    .filter((p) => p.h >= DESDE && p.h <= HASTA)
    .sort((a, b) => a.h - b.h);

  let max = null;
  let min = null;
  for (const p of puntos) {
    if (p.temp === null) continue;
    if (!max || p.temp > max.temp) max = p;
    if (!min || p.temp < min.temp) min = p;
  }

  // Open-Meteo da la probabilidad de la hora anterior: el dato de las 18:00 cubre de 17 a 18 h.
  const lluvias = [];
  for (const p of puntos) {
    if (p.h === DESDE || p.prob === null || p.prob < UMBRAL_LLUVIA) continue;
    const ultima = lluvias[lluvias.length - 1];
    if (ultima && ultima.hasta === p.h - 1) {
      ultima.hasta = p.h;
      ultima.prob = Math.max(ultima.prob, p.prob);
    } else {
      lluvias.push({ desde: p.h - 1, hasta: p.h, prob: p.prob });
    }
  }
  return { puntos, max, min, lluvias };
}

/** La lluvia probable en una frase, o null si no la hay. Es lo único que la franja escribe a la vista. */
export function notaLluvia({ lluvias }) {
  if (!lluvias || !lluvias.length) return null;
  return `Lluvia probable ${enumerar(lluvias.map((t) => `de ${t.desde} a ${t.hasta} h (hasta un ${t.prob} %)`))}.`;
}

/** Resumen en una o dos frases para el lector de pantalla (a la vista ya están la gráfica y sus etiquetas). */
export function resumenFranja(datos, cuando = 'hoy') {
  const { puntos, max, min } = datos;
  const sinDatos = `Sin previsión por horas para ${cuando}.`;
  if (!puntos.length) return sinDatos;
  const frases = [];
  if (max && min) {
    frases.push(max.temp === min.temp || grados(max.temp) === grados(min.temp)
      ? `De 7 a 23 h, ${grados(max.temp)}.`
      : `De 7 a 23 h, de ${grados(min.temp)} a ${grados(max.temp)}; la máxima, a las ${max.h} h.`);
  }
  const lluvia = notaLluvia(datos);
  if (lluvia) frases.push(lluvia);
  else if (puntos.some((p) => p.prob !== null)) frases.push('Sin lluvia probable.');
  return frases.join(' ') || sinDatos;
}

/** Tramos seguidos de horas con temperatura (un hueco corta el filete, no se inventa). */
function tramosTemp(puntos) {
  const tramos = [];
  let actual = [];
  for (const p of puntos) {
    if (p.temp === null) { if (actual.length) tramos.push(actual); actual = []; continue; }
    if (actual.length && p.h !== actual[actual.length - 1].h + 1) { tramos.push(actual); actual = []; }
    actual.push(p);
  }
  if (actual.length) tramos.push(actual);
  return tramos.filter((t) => t.length > 1);
}

/**
 * horas: las de `clima.hoy` ({hora:'YYYY-MM-DDTHH:00', temp, lluviaProb, …}).
 * marcas: [{desde, hasta, tipo: 'ventilar'|'evento'|'entrega', etiqueta}], con desde/hasta
 * como 'YYYY-MM-DDTHH:MM' en hora de casa. Vacío hasta la fase 4.
 */
export function Franja({ horas, ahora = new Date(), marcas = [], dia = diaFranja(ahora) }) {
  const hoyIso = dia.iso;
  const datos = leerFranja(horas, hoyIso);
  const { puntos, max, min } = datos;
  const resumen = resumenFranja(datos, dia.manana ? 'mañana' : 'hoy');
  const lluviaTexto = notaLluvia(datos);
  const hAhora = horaDecimal(ahora);
  const enRango = !dia.manana && hAhora >= DESDE && hAhora <= HASTA;
  const tAhora = enRango && max ? tempEn(puntos, hAhora) : null;

  const y = (t) => (max.temp === min.temp
    ? (Y_ARRIBA + Y_ABAJO) / 2
    : Y_ARRIBA + ((max.temp - t) / (max.temp - min.temp)) * (Y_ABAJO - Y_ARRIBA));
  const x = (h) => pct(h) * 16; // viewBox de 1600 de ancho

  const lluvia = puntos.filter((p) => p.h > DESDE && p.prob !== null && p.prob >= UMBRAL_LLUVIA);
  const marcasHoy = (marcas || []).filter((m) => m && typeof m.desde === 'string' && m.desde.slice(0, 10) === hoyIso)
    .map((m) => ({ ...m, d: horaDe(m.desde), h: typeof m.hasta === 'string' ? horaDe(m.hasta) : horaDe(m.desde) + 1 }))
    .filter((m) => m.h > DESDE && m.d < HASTA);

  // Una etiqueta junto a la línea de «ahora» se aparta a un lado para no quedar tachada.
  const lado = (h) => {
    if (enRango && Math.abs(pct(h) - pct(hAhora)) < 5) {
      return h < hAhora && pct(h) >= 8 ? ' franja__dato--antes' : ' franja__dato--despues';
    }
    return pct(h) < 8 ? ' franja__dato--inicio' : pct(h) > 92 ? ' franja__dato--fin' : '';
  };

  return html`<figure class="franja">
    <figcaption class="franja__dia">${dia.etiqueta}<span class="visually-hidden">. ${resumen}</span></figcaption>
    <div class="franja__vista" aria-hidden="true">
      ${marcasHoy.length > 0 && html`<div class="franja__marcas">
        ${marcasHoy.map((m) => html`<span class=${`franja__marca franja__marca--${m.tipo}`}
          style=${`left:${pct(m.d)}%;right:${100 - pct(m.h)}%`} title=${m.etiqueta}>${m.etiqueta}</span>`)}
      </div>`}
      <div class="franja__lienzo">
        ${enRango && html`<div class="franja__pasado" style=${`right:${100 - pct(hAhora)}%`}></div>`}
        <svg viewBox="0 0 1600 100" preserveAspectRatio="none" focusable="false">
          ${lluvia.map((p) => html`<line class="franja__lluvia" x1=${x(p.h - 1)} x2=${x(p.h)} y1=${Y_LLUVIA} y2=${Y_LLUVIA}
            style=${`opacity:${(0.45 + 0.55 * Math.min(1, (p.prob - UMBRAL_LLUVIA) / 70)).toFixed(2)}`} vector-effect="non-scaling-stroke" />`)}
          ${max && tramosTemp(puntos).map((t) => html`<polyline class="franja__temp" vector-effect="non-scaling-stroke"
            points=${t.map((p) => `${x(p.h)},${y(p.temp).toFixed(1)}`).join(' ')} />`)}
        </svg>
        ${max && html`<span class=${'franja__dato' + lado(max.h)} style=${`left:${pct(max.h)}%;top:${y(max.temp)}%`}>${grados(max.temp)}</span>`}
        ${min && min.h !== max.h && grados(min.temp) !== grados(max.temp) && html`<span class=${'franja__dato franja__dato--min' + lado(min.h)}
          style=${`left:${pct(min.h)}%;top:${y(min.temp)}%`}>${grados(min.temp)}</span>`}
        ${enRango && html`<div class="franja__ahora" style=${`left:${pct(hAhora)}%`}></div>`}
        ${tAhora !== null && html`<span class="franja__punto" style=${`left:${pct(hAhora)}%;top:${y(tAhora)}%`}></span>`}
      </div>
      <div class="franja__regla">
        ${ETIQUETAS.map((h) => html`<span class=${'franja__hora' + (h === DESDE ? ' franja__hora--inicio' : '')} style=${`left:${pct(h)}%`}>${h}</span>`)}
      </div>
    </div>
    ${lluviaTexto && html`<p class="franja__nota" aria-hidden="true">${lluviaTexto}</p>`}
    ${puntos.length > 0 && html`<table class="visually-hidden">
      <caption>Previsión por horas de ${dia.manana ? 'mañana' : 'hoy'}</caption>
      <thead><tr><th scope="col">Hora</th><th scope="col">Temperatura</th><th scope="col">Probabilidad de lluvia</th></tr></thead>
      <tbody>${puntos.map((p) => html`<tr>
        <th scope="row">${p.h}:00</th>
        <td>${p.temp === null ? 'sin dato' : grados(p.temp)}</td>
        <td>${p.prob === null ? 'sin dato' : `${p.prob} %`}</td>
      </tr>`)}</tbody>
    </table>`}
    ${marcasHoy.length > 0 && html`<ul class="visually-hidden">
      ${marcasHoy.map((m) => html`<li>${NOMBRES_MARCA[m.tipo] || 'Marca'}: ${m.etiqueta}, de ${horaTexto(m.d)} a ${horaTexto(m.h)} h</li>`)}
    </ul>`}
  </figure>`;
}
