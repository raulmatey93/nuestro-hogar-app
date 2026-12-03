import { html, useEffect, useState } from '../vendor/standalone.module.js';
import { Boton, Campo, Chip } from '../ui/controls.js';
import { Hoja } from '../ui/sheet.js';
import { insertar, cambiar, eliminar, actorActual } from '../store.js';
import { hoyMadrid } from '../lib/dates.js';
import { leerImporte, aTexto, categoriasDeGasto } from './dinero-comun.js';

const vacio = (hoy, personaId) => ({
  id: null, tipo: 'gasto', importe: '', concepto: '', categoriaId: '', personaId, fecha: hoy, tocoCategoria: false, origen: 'manual',
});

function desdeMovimiento(m) {
  return {
    id: m.id, tipo: m.importe > 0 ? 'ingreso' : 'gasto', importe: aTexto(Math.abs(m.importe)), concepto: m.concepto || '',
    categoriaId: m.categoriaId || '', personaId: m.personaId || '', fecha: m.fecha, tocoCategoria: true, origen: m.origen,
  };
}

/**
 * Hoja para apuntar un gasto (o ingreso) y para corregir un movimiento. Con `movimiento` edita; sin él, da de alta.
 * La categoría se propone sola por las palabras clave del concepto hasta que se toca una.
 */
export function HojaMovimiento({ abierta, movimiento, categorias, personas, onCerrar }) {
  const [f, setF] = useState(() => vacio(hoyMadrid(), actorActual() || ''));
  const [error, setError] = useState('');
  const [borrando, setBorrando] = useState(false);

  useEffect(() => {
    if (!abierta) return;
    setError(''); setBorrando(false);
    setF(movimiento ? desdeMovimiento(movimiento) : vacio(hoyMadrid(), actorActual() || ''));
  }, [abierta, movimiento && movimiento.id]);

  const poner = (k) => (v) => { setError(''); setF((p) => ({ ...p, [k]: v })); };
  const texto = (k) => (e) => poner(k)(e.currentTarget.value);
  const cambiaConcepto = (e) => {
    const concepto = e.currentTarget.value;
    setError('');
    setF((p) => ({ ...p, concepto, categoriaId: p.tocoCategoria ? p.categoriaId : (globalThis.NH.banco.categorizar(concepto, categorias) || '') }));
  };
  const elegirCategoria = (id) => setF((p) => ({ ...p, categoriaId: p.categoriaId === id ? '' : id, tocoCategoria: true }));

  const guardar = () => {
    const n = leerImporte(f.importe);
    if (n === null || n <= 0) { setError('Escribe un importe mayor que 0, por ejemplo 12,50.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) { setError('Elige la fecha del movimiento.'); return; }
    const importe = (f.tipo === 'ingreso' ? 1 : -1) * n;
    const concepto = f.concepto.trim() || (f.tipo === 'ingreso' ? 'Ingreso' : 'Gasto');
    const campos = { fecha: f.fecha, importe, concepto, categoriaId: f.categoriaId, personaId: f.personaId };
    if (f.id) cambiar('Movimientos', f.id, campos);
    else insertar('Movimientos', { ...campos, metodo: '', origen: 'manual', huella: '', facturaId: '', notas: '' });
    onCerrar();
  };

  const borrar = () => { eliminar('Movimientos', f.id); onCerrar(); };
  const cats = f.tipo === 'ingreso' ? categorias.filter((c) => c.tipo === 'ingreso') : categoriasDeGasto(categorias);

  return html`<${Hoja} abierta=${abierta} titulo=${f.id ? 'Movimiento' : 'Apuntar gasto'} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" onClick=${guardar}>Guardar<//>`}>
    <div class="dinero-hoja">
      <div class="chips" role="group" aria-label="Tipo de movimiento">
        <${Chip} activo=${f.tipo === 'gasto'} onClick=${() => setF((p) => ({ ...p, tipo: 'gasto', categoriaId: '', tocoCategoria: false }))}>Gasto<//>
        <${Chip} activo=${f.tipo === 'ingreso'} onClick=${() => setF((p) => ({ ...p, tipo: 'ingreso', categoriaId: '', tocoCategoria: false }))}>Ingreso<//>
      </div>
      <div class="dinero-hoja__par">
        <${Campo} etiqueta="Importe (€)" name="mov-importe" value=${f.importe} inputmode="decimal" autocomplete="off" placeholder="0,00"
          onInput=${texto('importe')} error=${error} />
        <${Campo} etiqueta="Fecha" name="mov-fecha" type="date" value=${f.fecha} onInput=${texto('fecha')} />
      </div>
      <${Campo} etiqueta="Concepto" name="mov-concepto" value=${f.concepto} autocomplete="off" placeholder="En qué ha sido"
        onInput=${cambiaConcepto} />
      <div class="campo"><span class="campo__etiqueta">Categoría</span>
        ${cats.length === 0
          ? html`<p class="texto-2">${f.tipo === 'ingreso' ? 'Los ingresos pueden quedar sin categoría.' : 'Todavía no hay categorías. Puedes activar las habituales desde Resumen.'}</p>`
          : html`<div class="chips" role="group" aria-label="Categoría">
            ${cats.map((c) => html`<${Chip} activo=${f.categoriaId === c.id} onClick=${() => elegirCategoria(c.id)}>${c.nombre}<//>`)}
          </div>`}
      </div>
      ${personas.length > 0 && html`<div class="campo"><span class="campo__etiqueta">Persona</span>
        <div class="chips" role="group" aria-label="Persona">
          ${personas.map((p) => html`<${Chip} activo=${f.personaId === p.id} onClick=${() => poner('personaId')(f.personaId === p.id ? '' : p.id)}>${p.nombre}<//>`)}
        </div></div>`}
      ${f.id && f.origen !== 'manual' && html`<p class="nota">Este movimiento viene de ${f.origen === 'csv' ? 'el banco' : f.origen === 'compra' ? 'una compra cerrada' : 'una factura'}. Si lo borras y vuelves a importar el mismo CSV, volverá a aparecer.</p>`}
      ${f.id && (borrando
        ? html`<${Boton} tipo="texto" icono="basura" class="dinero-peligro" onClick=${borrar}>Sí, eliminar este movimiento<//>`
        : html`<${Boton} tipo="texto" icono="basura" class="dinero-peligro" onClick=${() => setBorrando(true)}>Eliminar<//>`)}
    </div>
  <//>`;
}
