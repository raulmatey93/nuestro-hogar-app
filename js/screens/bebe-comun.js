// Piezas compartidas por Bebé, Paquetes y Documentos (F7b).
import { html } from '../vendor/standalone.module.js';

/** Lista desplegable con etiqueta; `opciones`: [{ valor, texto }]. */
export function Seleccion({ etiqueta, valor, opciones, onCambio, name }) {
  const id = `campo-${name}`;
  return html`<div class="campo">
    <label class="campo__etiqueta" for=${id}>${etiqueta}</label>
    <select id=${id} name=${name} class="campo__control" value=${valor} onChange=${(e) => onCambio(e.currentTarget.value)}>
      ${opciones.map((o) => html`<option value=${o.valor} selected=${o.valor === valor}>${o.texto}</option>`)}
    </select>
    <p class="campo__ayuda"></p>
  </div>`;
}

/** Mensaje de la guardia de datos sensibles si algún campo parece una tarjeta o un IBAN; '' si todo bien. */
export function mensajeSensible(campos) {
  const NH = globalThis.NH;
  if (!NH || !NH.sensibles) return '';
  const r = NH.sensibles.revisar(campos);
  return r ? NH.sensibles.mensaje(r.tipo) : '';
}

export const esEnlace = (s) => /^https?:\/\/\S+$/i.test(String(s || '').trim());

/** 'YYYY-MM-DD' válido (lo que da <input type="date">) o ''. */
export const fechaValida = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : '');

/** Texto de días: «hoy», «mañana», «en 5 días», «hace 2 días». */
export function diasTexto(dias) {
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  if (dias === -1) return 'ayer';
  return dias > 0 ? `en ${dias} días` : `hace ${-dias} días`;
}
