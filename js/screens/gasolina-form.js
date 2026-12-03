import { html, useEffect, useRef, useState } from '../vendor/standalone.module.js';
import { Boton, Campo } from '../ui/controls.js';
import { Icono } from '../ui/icons.js';
import { Hoja } from '../ui/sheet.js';
import { insertar, cambiar, eliminar } from '../store.js';
import { llamar } from '../api.js';
import { MAX_BYTES, comprimirFoto, leerBase64 } from '../ui/archivo.js';
import { Seleccion, fechaValida, mensajeSensible } from './bebe-comun.js';
import { fechaCorta } from '../lib/dates.js';
import { euros } from '../lib/format.js';

const POR_DEFECTO = 'Gasóleo A';

/** '38,76', '1.669', ' 1,669 € ' → número sin redondear; vacío → null; no válido → NaN. */
export function leerNumero(texto) {
  const t = String(texto === null || texto === undefined ? '' : texto).replace(/[€\s  L]/gi, '').replace(',', '.');
  if (t === '') return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
}

const redondea = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
const aTexto = (n) => (typeof n === 'number' ? String(n).replace('.', ',') : '');
const VACIO = { id: null, fecha: '', hora: '', estacion: '', marca: '', combustible: POR_DEFECTO, litros: '', precioLitro: '', total: '', descuento: '', factura: '', notas: '' };

function desdeRepostaje(r, hoyIso) {
  if (!r) return { ...VACIO, fecha: hoyIso };
  return {
    id: r.id, fecha: r.fecha || '', hora: r.hora || '', estacion: r.estacion || '', marca: r.marca || '',
    combustible: r.combustible || POR_DEFECTO, litros: aTexto(r.litros), precioLitro: aTexto(r.precioLitro),
    total: aTexto(typeof r.total === 'number' ? r.total : r.importe), descuento: aTexto(r.descuento),
    factura: r.factura || '', notas: r.notas || '',
  };
}

/** Texto del formulario → { campos } listos para guardar o { error, campo }. */
function validar(f) {
  const fecha = fechaValida(f.fecha);
  if (!fecha) return { error: 'Elige la fecha del repostaje.', campo: 'fecha' };
  if (f.hora && !/^\d{2}:\d{2}$/.test(f.hora)) return { error: 'La hora debe tener el formato 18:30.', campo: 'hora' };
  const nums = {};
  for (const [k, etiqueta] of [['litros', 'los litros'], ['precioLitro', 'el precio por litro'], ['total', 'el total pagado'], ['descuento', 'el descuento']]) {
    const n = leerNumero(f[k]);
    if (Number.isNaN(n)) return { error: `Escribe ${etiqueta} como un número, por ejemplo ${k === 'precioLitro' ? '1,669' : '38,76'}.`, campo: k };
    nums[k] = n;
  }
  if (nums.total === null || nums.total <= 0) return { error: 'Escribe lo que has pagado (mayor que 0).', campo: 'total' };
  if (nums.litros !== null && nums.litros <= 0) return { error: 'Los litros deben ser mayores que 0.', campo: 'litros' };
  return {
    campos: {
      fecha, hora: f.hora || '', estacion: f.estacion.trim(), marca: f.marca.trim(), combustible: f.combustible,
      litros: nums.litros === null ? null : redondea(nums.litros, 2),
      precioLitro: nums.precioLitro === null ? null : redondea(nums.precioLitro, 3),
      total: redondea(nums.total, 2),
      descuento: nums.descuento === null ? null : redondea(nums.descuento, 2),
      factura: f.factura.trim(), notas: f.notas.trim(),
    },
  };
}

const textoNum = (n, d) => (typeof n === 'number' && Number.isFinite(n) ? String(redondea(n, d)).replace('.', ',') : null);

/** Hoja de alta y edición de un repostaje. `repostaje`: fila a editar, `{}` para uno nuevo, null cerrada. */
export function RepostajeHoja({ repostaje, hoyIso, repostajes, onCerrar }) {
  const [f, setF] = useState(VACIO);
  const [errores, setErrores] = useState({});
  const [aviso, setAviso] = useState('');
  const [lectura, setLectura] = useState({ fase: 'quieto', error: '', motivos: [] });
  const [desdeTicket, setDesdeTicket] = useState(false);
  const entrada = useRef(null);
  useEffect(() => {
    if (!repostaje) return;
    setErrores({}); setAviso(''); setDesdeTicket(false);
    setLectura({ fase: 'quieto', error: '', motivos: [] });
    setF(desdeRepostaje(repostaje.id ? repostaje : null, hoyIso));
  }, [repostaje]);

  const poner = (k) => (e) => { const v = e.currentTarget.value; setErrores({}); setF((p) => ({ ...p, [k]: v })); };

  // Si hay litros y precio y el total sigue vacío, lo sugiere al salir del campo; nunca pisa lo escrito.
  const sugerirTotal = () => setF((p) => {
    if (p.total.trim() !== '') return p;
    const l = leerNumero(p.litros); const pr = leerNumero(p.precioLitro); const d = leerNumero(p.descuento) || 0;
    if (!(l > 0) || !(pr > 0) || Number.isNaN(d)) return p;
    const t = textoNum(Math.max(0, l * pr - d), 2);
    return t ? { ...p, total: t } : p;
  });

  // Duplicado: solo al apuntar uno nuevo (al editar, el propio repostaje coincidiría consigo mismo).
  const aDuplicar = () => {
    if (!repostaje || repostaje.id) return null;
    const v = validar(f);
    if (!v.campos) return null;
    return globalThis.NH.gasolina.duplicado(repostajes, v.campos);
  };
  const dup = aDuplicar();

  const leer = async (e) => {
    const archivo = e.currentTarget.files && e.currentTarget.files[0];
    e.currentTarget.value = '';
    if (!archivo) return;
    const esPdf = archivo.type === 'application/pdf';
    if (!esPdf && !archivo.type.startsWith('image/')) { setLectura({ fase: 'error', error: 'Elige un PDF o una foto del ticket.', motivos: [] }); return; }
    if (esPdf && archivo.size > MAX_BYTES) {
      setLectura({ fase: 'error', motivos: [], error: `Este PDF pesa ${Math.round(archivo.size / 1024)} KB y el servidor admite hasta ${Math.round(MAX_BYTES / 1024)} KB. Apunta el repostaje a mano.` });
      return;
    }
    setLectura({ fase: 'leyendo', error: '', motivos: [] });
    try {
      let datos;
      if (esPdf) datos = { nombre: archivo.name, tipo: 'application/pdf', base64: await leerBase64(archivo) };
      else {
        try { datos = await comprimirFoto(archivo); } catch (err) {
          setLectura({ fase: 'error', motivos: [], error: `${err.message} Prueba con otra foto o apunta el repostaje a mano.` });
          return;
        }
      }
      const r = await llamar('gasolina.leerTicket', { nombre: datos.nombre, tipo: datos.tipo, base64: datos.base64 }, { tiempoMaxMs: 60000 });
      const t = (r && r.ticket) || {};
      // Lo que el ticket ha leído sustituye a lo que hubiera (el ticket manda); lo que no ha leído se deja como está.
      setF((p) => {
        const n = { ...p };
        if (fechaValida(t.fecha)) n.fecha = t.fecha;
        if (/^\d{2}:\d{2}$/.test(t.hora || '')) n.hora = t.hora;
        if (t.estacion) n.estacion = t.estacion;
        if (t.marca) n.marca = t.marca;
        if (t.factura) n.factura = String(t.factura);
        if (t.combustible) {
          const lista = globalThis.NH.gasolina.COMBUSTIBLES;
          n.combustible = lista.find((c) => c.toLowerCase() === String(t.combustible).toLowerCase()) || p.combustible;
        }
        const l = textoNum(t.litros, 2); if (l) n.litros = l;
        const pr = textoNum(t.precioLitro, 3); if (pr) n.precioLitro = pr;
        const tot = textoNum(t.total, 2); if (tot) n.total = tot;
        const d = textoNum(t.descuento, 2); if (d) n.descuento = d;
        return n;
      });
      setDesdeTicket(true); setErrores({});
      setLectura({ fase: 'hecho', error: '', motivos: Array.isArray(t.motivos) ? t.motivos.filter(Boolean) : [] });
    } catch (err) {
      const msg = err && err.red ? 'No hay conexión. Cuando vuelva, elige el ticket otra vez.' : (err && err.message) || 'No se ha podido leer el ticket.';
      setLectura({ fase: 'error', error: msg, motivos: [] });
    }
  };

  const guardar = () => {
    const v = validar(f);
    if (!v.campos) { setErrores({ [v.campo]: v.error }); return; }
    if (dup) { setAviso(`Este ticket ya está apuntado (${fechaCorta(dup.fecha, hoyIso)}, ${euros(dup.total)}).`); return; }
    const sensible = mensajeSensible(v.campos);
    if (sensible) { setErrores({ notas: sensible }); return; }
    const { campos } = v;
    // Bruto del combustible = pagado + descuento. Al editar solo se recalcula si cambian el total o el descuento
    // (un ticket del correo con algo más que combustible guarda su bruto real).
    const bruto = redondea(campos.total + (campos.descuento || 0), 2);
    if (repostaje.id) {
      const cambia = campos.total !== repostaje.total || (campos.descuento || null) !== (repostaje.descuento || null);
      cambiar('Repostajes', repostaje.id, cambia ? { ...campos, importe: bruto } : campos);
    } else insertar('Repostajes', { ...campos, importe: bruto, origen: desdeTicket ? 'ticket' : 'manual' });
    onCerrar();
  };

  const leyendo = lectura.fase === 'leyendo';
  return html`<${Hoja} abierta=${!!repostaje} titulo=${repostaje && repostaje.id ? 'Repostaje' : 'Apuntar repostaje'} onCerrar=${onCerrar}
    pie=${html`<${Boton} onClick=${onCerrar}>Cancelar<//><${Boton} tipo="primario" disabled=${!!dup} onClick=${guardar}>Guardar<//>`}>
    ${repostaje && html`<div class="formulario">
      ${!repostaje.id && html`<div class="subida" aria-busy=${leyendo ? 'true' : 'false'}>
        <input ref=${entrada} type="file" accept="application/pdf,image/*" hidden aria-label="Ticket de gasolina, PDF o foto" onChange=${leer} />
        <${Boton} icono="subir" ocupado=${leyendo} disabled=${leyendo} onClick=${() => entrada.current && entrada.current.click()}>
          ${leyendo ? 'Leyendo el ticket…' : 'Leer un ticket (PDF o foto)'}<//>
        <p class="texto-2" role="status" aria-live="polite">
          ${leyendo ? 'Leyendo el ticket…' : lectura.fase === 'hecho' ? 'Ticket leído. Revisa los datos antes de guardar.' : ''}</p>
        ${lectura.error && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />${lectura.error}</p>`}
        ${lectura.motivos.length > 0 && html`<p class="texto-2">Revisa: ${lectura.motivos.join('; ')}.</p>`}
      </div>`}
      ${dup && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />Este ticket ya está apuntado (${fechaCorta(dup.fecha, hoyIso)}, ${euros(dup.total)}).</p>`}
      ${aviso && !dup && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />${aviso}</p>`}
      <div class="formulario__par">
        <${Campo} etiqueta="Fecha" name="gas-fecha" type="date" required value=${f.fecha} onInput=${poner('fecha')} error=${errores.fecha} />
        <${Campo} etiqueta="Hora" name="gas-hora" type="time" value=${f.hora} onInput=${poner('hora')} error=${errores.hora} />
      </div>
      <${Campo} etiqueta="Estación" name="gas-estacion" value=${f.estacion} onInput=${poner('estacion')} autocomplete="off" />
      <${Seleccion} etiqueta="Combustible" name="gas-comb" valor=${f.combustible}
        opciones=${(f.combustible && !globalThis.NH.gasolina.COMBUSTIBLES.includes(f.combustible) ? [f.combustible] : []).concat(globalThis.NH.gasolina.COMBUSTIBLES).map((c) => ({ valor: c, texto: c }))}
        onCambio=${(v) => setF((p) => ({ ...p, combustible: v }))} />
      <div class="formulario__par">
        <${Campo} etiqueta="Litros" name="gas-litros" inputmode="decimal" value=${f.litros} onInput=${poner('litros')} onBlur=${sugerirTotal} error=${errores.litros} autocomplete="off" />
        <${Campo} etiqueta="Precio por litro (€)" name="gas-precio" inputmode="decimal" value=${f.precioLitro} onInput=${poner('precioLitro')} onBlur=${sugerirTotal} error=${errores.precioLitro} autocomplete="off" />
      </div>
      <div class="formulario__par">
        <${Campo} etiqueta="Total pagado (€)" name="gas-total" inputmode="decimal" required value=${f.total} onInput=${poner('total')} error=${errores.total} autocomplete="off" />
        <${Campo} etiqueta="Descuento (€)" name="gas-desc" inputmode="decimal" value=${f.descuento} onInput=${poner('descuento')} onBlur=${sugerirTotal} error=${errores.descuento} autocomplete="off" />
      </div>
      <${Campo} etiqueta="Notas" name="gas-notas" multilinea value=${f.notas} onInput=${poner('notas')} error=${errores.notas} />
      ${repostaje.id && html`<${Boton} tipo="texto" icono="basura" class="bebe-peligro" onClick=${() => { eliminar('Repostajes', repostaje.id); onCerrar(); }}>Eliminar repostaje<//>`}
    </div>`}
  <//>`;
}
