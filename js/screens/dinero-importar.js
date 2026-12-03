import { html, useMemo, useState } from '../vendor/standalone.module.js';
import { Boton, Interruptor } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { insertar, cambiar } from '../store.js';
import { hoyMadrid, fechaCorta } from '../lib/dates.js';
import { euros } from '../lib/format.js';

/** Los bancos exportan en UTF-8 o en Windows-1252: se prueba el primero y, si falla, el segundo. */
async function leerTexto(archivo) {
  const buf = await archivo.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

function Selector({ etiqueta, valor, onCambio, etiquetas, opcional }) {
  return html`<label class="campo"><span class="campo__etiqueta">${etiqueta}</span>
    <select class="campo__control" value=${String(valor)} onChange=${(e) => onCambio(Number(e.currentTarget.value))}>
      ${opcional && html`<option value="-1" selected=${valor === -1}>Ninguna</option>`}
      ${etiquetas.map((t, i) => html`<option value=${i} selected=${valor === i}>${t}</option>`)}
    </select></label>`;
}

/** Cuando no se reconocen las columnas: se eligen a mano. */
function Mapeo({ leido, onAplicar, onCancelar }) {
  const n = leido.etiquetas.length;
  const [m, setM] = useState({ fecha: 0, importe: Math.min(1, n - 1), concepto: Math.min(2, n - 1), cargo: -1, abono: -1, cabecera: leido.filaCabecera >= 0 });
  const poner = (k) => (v) => setM((p) => ({ ...p, [k]: v }));
  const aplicar = () => onAplicar({
    columnas: { fecha: m.fecha, importe: m.cargo >= 0 || m.abono >= 0 ? -1 : m.importe, cargo: m.cargo, abono: m.abono, concepto: [m.concepto] },
    filaCabecera: m.cabecera ? Math.max(0, leido.filaCabecera) : -1,
  });
  return html`<section class="bloque" aria-labelledby="imp-mapeo">
    <h2 id="imp-mapeo">Indica qué es cada columna</h2>
    <p class="texto-2">No he reconocido las columnas de este archivo. Elige cuál es la fecha, el importe y el concepto; solo hace falta una vez por archivo.</p>
    ${leido.muestra.length > 0 && html`<div class="dinero-muestra" tabindex="0" role="region" aria-label="Primeras líneas del archivo">
      <table><tbody>${leido.muestra.map((f) => html`<tr>${f.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table></div>`}
    <div class="formulario">
      <${Selector} etiqueta="Fecha" valor=${m.fecha} onCambio=${poner('fecha')} etiquetas=${leido.etiquetas} />
      <${Selector} etiqueta="Importe (negativo si es gasto)" valor=${m.importe} onCambio=${poner('importe')} etiquetas=${leido.etiquetas} />
      <${Selector} etiqueta="Concepto" valor=${m.concepto} onCambio=${poner('concepto')} etiquetas=${leido.etiquetas} />
      <div class="formulario__par">
        <${Selector} etiqueta="Cargos (si van aparte)" valor=${m.cargo} onCambio=${poner('cargo')} etiquetas=${leido.etiquetas} opcional />
        <${Selector} etiqueta="Abonos (si van aparte)" valor=${m.abono} onCambio=${poner('abono')} etiquetas=${leido.etiquetas} opcional />
      </div>
      <${Interruptor} etiqueta="La primera fila con texto son las cabeceras" marcado=${m.cabecera} onCambio=${poner('cabecera')} />
      <div class="formulario__acciones">
        <${Boton} onClick=${onCancelar}>Elegir otro archivo<//>
        <${Boton} tipo="primario" onClick=${aplicar}>Leer con esta elección<//>
      </div>
    </div>
  </section>`;
}

/** Importación del CSV del banco: archivo, vista previa con duplicados omitidos y parejas por confirmar, y escritura. */
export function ImportarCsv({ datos, onTerminar }) {
  const { movimientos, categorias, servicios, facturas } = datos;
  const NH = globalThis.NH;
  const [texto, setTexto] = useState('');
  const [nombre, setNombre] = useState('');
  const [opciones, setOpciones] = useState(undefined);
  const [error, setError] = useState('');
  const [quitadas, setQuitadas] = useState(() => new Set());
  const [hecho, setHecho] = useState(null);

  const leido = useMemo(() => (texto ? NH.banco.leerCsv(texto, opciones) : null), [texto, opciones]);
  const plan = useMemo(() => {
    if (!leido || leido.requiereMapeo || leido.filas.length === 0) return null;
    const { nuevos, duplicados } = NH.banco.nuevos(leido.filas, movimientos);
    const emp = NH.banco.emparejar(nuevos, movimientos, facturas, servicios);
    const ausentes = NH.banco.cargosAusentes(leido.filas, facturas, servicios);
    return { nuevos, duplicados, parejas: emp.parejas, porFactura: emp.facturas, ausentes };
  }, [leido, movimientos, facturas, servicios]);

  const elegir = async (e) => {
    const archivo = e.currentTarget.files && e.currentTarget.files[0];
    e.currentTarget.value = '';
    if (!archivo) return;
    setError('');
    try {
      const t = await leerTexto(archivo);
      if (!t.trim()) { setError('El archivo está vacío.'); return; }
      setTexto(t); setNombre(archivo.name); setOpciones(undefined); setQuitadas(new Set());
    } catch {
      setError('No he podido leer el archivo. Descárgalo de nuevo desde la web de tu banco en formato CSV.');
    }
  };
  const reiniciar = () => { setTexto(''); setNombre(''); setOpciones(undefined); setQuitadas(new Set()); setHecho(null); };
  const alternar = (huella) => setQuitadas((q) => { const n = new Set(q); if (n.has(huella)) n.delete(huella); else n.add(huella); return n; });

  const aceptadasParejas = plan ? plan.parejas.filter((p) => !quitadas.has(p.huella)) : [];
  const aceptadasFacturas = plan ? plan.porFactura.filter((p) => !quitadas.has(p.huella)) : [];
  const usadas = new Set([...aceptadasParejas, ...aceptadasFacturas].map((p) => p.huella));
  const sueltas = plan ? plan.nuevos.filter((l) => !usadas.has(l.huella)) : [];

  const importar = () => {
    sueltas.forEach((l) => insertar('Movimientos', {
      fecha: l.fecha, importe: l.importe, concepto: l.concepto, categoriaId: NH.banco.categorizar(l.concepto, categorias) || '',
      personaId: '', metodo: 'banco', origen: 'csv', huella: l.huella, facturaId: '', notas: '',
    }));
    aceptadasParejas.forEach((p) => cambiar('Movimientos', p.movimientoId, { huella: p.huella }));
    aceptadasFacturas.forEach((p) => {
      const f = facturas.find((x) => x.id === p.facturaId);
      const s = servicios.find((x) => x.id === (f && f.servicioId));
      const id = insertar('Movimientos', {
        fecha: p.leido.fecha, importe: p.leido.importe, concepto: p.leido.concepto,
        categoriaId: (s && s.categoriaId) || NH.banco.categorizar(p.leido.concepto, categorias) || '',
        personaId: '', metodo: 'banco', origen: 'factura', huella: p.huella, facturaId: p.facturaId, notas: '',
      });
      cambiar('Facturas', p.facturaId, { fechaPago: p.leido.fecha, movimientoId: id, estado: '' });
    });
    const pagadas = new Set(aceptadasFacturas.map((p) => p.facturaId));
    const ausentes = plan.ausentes.filter((id) => !pagadas.has(id));
    ausentes.forEach((id) => cambiar('Facturas', id, { estado: NH.dinero.CARGO_AUSENTE }));
    setHecho({ nuevos: sueltas.length, parejas: aceptadasParejas.length, facturas: aceptadasFacturas.length, ausentes: ausentes.length, omitidas: plan.duplicados.length });
  };

  const cabecera = html`<div class="bloque__cabecera"><h2>Importar CSV del banco</h2>
    <${Boton} tipo="texto" onClick=${onTerminar}>Volver<//></div>`;

  if (hecho) {
    return html`<section class="bloque" aria-live="polite">
      ${cabecera}
      <p class="nota"><${Icono} nombre="circulo-check" tam=${18} />
        <span>Importados ${hecho.nuevos} ${hecho.nuevos === 1 ? 'movimiento' : 'movimientos'}.
        ${hecho.omitidas > 0 ? ` ${hecho.omitidas} ya estaban y se han omitido.` : ''}
        ${hecho.parejas > 0 ? ` ${hecho.parejas} se han unido a compras o gastos que ya tenías.` : ''}
        ${hecho.facturas > 0 ? ` ${hecho.facturas} ${hecho.facturas === 1 ? 'factura marcada' : 'facturas marcadas'} como pagada${hecho.facturas === 1 ? '' : 's'}.` : ''}</span></p>
      ${hecho.ausentes > 0 && html`<p class="nota nota--aviso"><${Icono} nombre="alerta" tam=${18} />
        <span>${hecho.ausentes === 1 ? 'Una factura domiciliada' : `${hecho.ausentes} facturas domiciliadas`} tenía el cargo previsto dentro de este archivo y no aparece en el banco. Te aviso en Hoy hasta que lo confirmes en Facturas.</span></p>`}
      <div class="formulario__acciones"><${Boton} tipo="primario" onClick=${onTerminar}>Ver movimientos<//><${Boton} onClick=${reiniciar}>Importar otro archivo<//></div>
    </section>`;
  }

  if (!texto) {
    return html`<section class="bloque">
      ${cabecera}
      <p class="texto-2">Descarga el archivo CSV de tus movimientos desde la web o la app de tu banco y elígelo aquí. Se lee en este dispositivo.
        Antes de guardar nada verás una vista previa: lo ya importado se omite y lo que coincide con compras o facturas se propone unir para no contarlo dos veces.</p>
      <label class="btn btn--primario dinero-archivo"><${Icono} nombre="archivo" tam=${18} />Elegir archivo CSV
        <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange=${elegir} class="solo-lectores" /></label>
      ${error && html`<p class="campo__ayuda campo__ayuda--error" role="alert">${error}</p>`}
    </section>`;
  }

  if (leido.requiereMapeo || !plan) {
    return html`<div class="bloque">${cabecera}
      ${leido.columnas ? html`<p class="nota nota--aviso"><${Icono} nombre="alerta" tam=${18} /><span>Con esa elección no he podido leer ninguna línea de ${nombre}. Prueba con otras columnas.</span></p>` : ''}
      <${Mapeo} leido=${leido} onCancelar=${reiniciar} onAplicar=${setOpciones} /></div>`;
  }

  return html`
    <section class="bloque" aria-labelledby="imp-resumen">
      ${cabecera}
      <h3 id="imp-resumen" class="dinero-archivo-nombre">${nombre}</h3>
      <div class="cifras">
        <p class="cifra"><span class="cifra__valor num">${leido.filas.length}</span><span class="cifra__etiqueta">líneas leídas</span></p>
        <p class="cifra"><span class="cifra__valor num">${plan.nuevos.length}</span><span class="cifra__etiqueta">nuevas</span></p>
        <p class="cifra"><span class="cifra__valor num">${plan.duplicados.length}</span><span class="cifra__etiqueta">ya importadas, se omiten</span></p>
      </div>
      ${leido.descartadas.length > 0 && html`<p class="nota"><${Icono} nombre="info" tam=${18} /><span>${leido.descartadas.length} ${leido.descartadas.length === 1 ? 'línea sin fecha o sin importe legible se ha dejado fuera' : 'líneas sin fecha o sin importe legible se han dejado fuera'} (por ejemplo, cabeceras o totales).</span></p>`}
      ${plan.ausentes.length > 0 && html`<p class="nota nota--aviso"><${Icono} nombre="alerta" tam=${18} /><span>${plan.ausentes.length === 1 ? 'Una factura domiciliada tiene' : `${plan.ausentes.length} facturas domiciliadas tienen`} su cargo previsto dentro de este archivo y no aparece en el banco. Al importar se avisará en Hoy.</span></p>`}
    </section>

    ${(plan.parejas.length > 0 || plan.porFactura.length > 0) && html`<section class="bloque" aria-labelledby="imp-parejas">
      <div class="bloque__cabecera"><h2 id="imp-parejas">Parece que ya lo tenías</h2></div>
      <p class="texto-2">Mismo importe y fecha a menos de tres días. Si lo confirmas, no se cuenta dos veces. Desmarca lo que no sea lo mismo.</p>
      <ul class="filas">
        ${plan.parejas.map((p) => {
          const m = movimientos.find((x) => x.id === p.movimientoId);
          return html`<li><label class="dinero-pareja">
            <input type="checkbox" checked=${!quitadas.has(p.huella)} onChange=${() => alternar(p.huella)} />
            <span class="fila__principal"><span class="fila__titulo">${p.leido.concepto}</span>
              <span class="fila__meta">Banco ${fechaCorta(p.leido.fecha, hoyMadrid())}, ${euros(p.leido.importe)}. Coincide con ${m ? (m.origen === 'compra' ? 'la compra' : m.origen === 'factura' ? 'la factura' : 'el gasto') : 'un movimiento'} del ${m ? fechaCorta(m.fecha, hoyMadrid()) : ''}${m && m.concepto ? ` (${m.concepto})` : ''}.</span></span>
          </label></li>`;
        })}
        ${plan.porFactura.map((p) => {
          const f = facturas.find((x) => x.id === p.facturaId);
          const s = servicios.find((x) => x.id === (f && f.servicioId));
          return html`<li><label class="dinero-pareja">
            <input type="checkbox" checked=${!quitadas.has(p.huella)} onChange=${() => alternar(p.huella)} />
            <span class="fila__principal"><span class="fila__titulo">${p.leido.concepto}</span>
              <span class="fila__meta">Banco ${fechaCorta(p.leido.fecha, hoyMadrid())}, ${euros(p.leido.importe)}. Marcar como pagada la factura de ${s ? s.nombre : 'un servicio'}${f && f.cargoPrevisto ? ` con cargo el ${fechaCorta(f.cargoPrevisto, hoyMadrid())}` : ''}.</span></span>
          </label></li>`;
        })}
      </ul>
    </section>`}

    <section class="bloque" aria-labelledby="imp-nuevas">
      <div class="bloque__cabecera"><h2 id="imp-nuevas">Se añadirán ${sueltas.length}</h2></div>
      ${sueltas.length === 0 ? html`<p class="texto-2">No hay nada nuevo que añadir.</p>` : html`<ul class="filas">
        ${sueltas.slice(0, 50).map((l) => {
          const cat = categorias.find((c) => c.id === NH.banco.categorizar(l.concepto, categorias));
          return html`<li><div class="fila">
            <span class="fila__principal"><span class="fila__titulo">${l.concepto}</span>
              <span class="fila__meta">${fechaCorta(l.fecha, hoyMadrid())}${cat ? `, ${cat.nombre}` : ', sin categoría'}</span></span>
            <span class=${'num' + (l.importe > 0 ? ' dinero-ingreso' : '')}>${euros(l.importe)}</span>
          </div></li>`;
        })}
      </ul>
      ${sueltas.length > 50 && html`<p class="texto-2">Y ${sueltas.length - 50} más.</p>`}`}
      <div class="formulario__acciones">
        <${Boton} onClick=${reiniciar}>Cancelar<//>
        <${Boton} tipo="primario" icono="check" disabled=${sueltas.length + aceptadasParejas.length + aceptadasFacturas.length === 0} onClick=${importar}>Importar<//>
      </div>
    </section>`;
}
