import { html, useMemo } from '../vendor/standalone.module.js';
import { Icono } from '../ui/icons.js';
import { useTabla } from '../store.js';
import { numero } from '../lib/format.js';

// Datos y piezas comunes de Piscina: todo se deriva de useTabla, así una lectura nueva
// actualiza el estado, los gráficos y el aviso de presión sin más.

export const piscinaNH = () => globalThis.NH && globalThis.NH.piscina;

export const num = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') { const n = Number(v.replace(',', '.')); return Number.isFinite(n) ? n : null; }
  return null;
};

/** Lee un número escrito a mano (coma o punto). null si está vacío o no es un número. */
export const leerNumero = (s) => num(String(s ?? ''));

export const dec = (v, d = 2) => (num(v) === null ? '' : numero(Math.round(v * 10 ** d) / 10 ** d));

/** Un producto es «de piscina» por su categoría, o si ya tiene concentración o dosis. */
export function esDePiscina(p) {
  const cat = String(p.categoria || '').toLowerCase();
  return cat.includes('piscina') || num(p.concentracion) > 0 || String(p.notasDosis || '').trim() !== '';
}

/** Ajustes de la piscina (fila `piscina` de Ajustes), lecturas, operaciones y productos de piscina. */
export function usePiscina(hoyIso) {
  const lecturas = useTabla('PiscinaLecturas');
  const operaciones = useTabla('PiscinaOperaciones');
  const filasAjustes = useTabla('Ajustes');
  const productos = useTabla('Productos');
  const P = piscinaNH();

  const fila = filasAjustes.find((a) => a.id === 'piscina') || null;
  const ajustes = useMemo(() => (P ? P.ajustesCon(fila && fila.valor) : null), [fila && JSON.stringify(fila.valor), !!P]);
  const estado = useMemo(() => (P ? P.estado(lecturas, operaciones, ajustes, hoyIso) : null),
    [lecturas, operaciones, ajustes, hoyIso]);
  const deLaPiscina = useMemo(() => productos.filter(esDePiscina).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es')), [productos]);

  return { lecturas, operaciones, productos: deLaPiscina, ajustes, hayAjustes: !!fila, estado, ajustesFila: fila };
}

export const textoDias = (n) => (n === null ? '' : n <= 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`);

/** Avisos fijos de seguridad: siempre visibles junto a cualquier dosis. */
export function AvisosSeguridad() {
  return html`<div class="piscina-seguridad" role="note">
    <p class="piscina-seguridad__titulo"><${Icono} nombre="alerta" tam=${16} />Seguridad con los productos</p>
    <ul>
      <li>Nunca mezcles productos entre sí.</li>
      <li>Nunca juntes cloro con ácido.</li>
      <li>Añade cada producto por separado, directamente al agua y con la bomba en marcha.</li>
      <li>Deja pasar tiempo entre un producto y el siguiente.</li>
    </ul>
  </div>`;
}
