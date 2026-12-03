import { html, useState, useRef } from '../vendor/standalone.module.js';
import { Boton, Campo } from './controls.js';
import { Icono } from './icons.js';
import { llamar } from '../api.js';

// El servidor admite 1 MB de petición y el base64 pesa un tercio más: unos 700 KB de archivo (igual que backend/core/96-archivos.js).
export const MAX_BYTES = 700 * 1024;
export const LADO_MAX = 1600;
const CALIDADES = [0.82, 0.7, 0.58, 0.46];

/** Tamaño reducido para que el lado mayor no pase de `max`, sin ampliar. */
export function escalar(ancho, alto, max = LADO_MAX) {
  const k = Math.min(1, max / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * k)), alto: Math.max(1, Math.round(alto * k)) };
}

const bytesDeBase64 = (b64) => Math.floor(b64.length * 3 / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);

function cargarImagen(archivo) {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolver(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error('No se ha podido leer la foto.')); };
    img.src = url;
  });
}

/** Foto → JPEG de lado máximo 1600 px, bajando calidad y tamaño hasta que quepa. Devuelve { base64, tipo, nombre } o lanza. */
export async function comprimirFoto(archivo) {
  const img = await cargarImagen(archivo);
  let { ancho, alto } = escalar(img.naturalWidth, img.naturalHeight);
  for (let ronda = 0; ronda < 4; ronda++) {
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ancho, alto);
    ctx.drawImage(img, 0, 0, ancho, alto);
    for (const q of CALIDADES) {
      const base64 = lienzo.toDataURL('image/jpeg', q).split(',')[1] || '';
      if (base64 && bytesDeBase64(base64) <= MAX_BYTES) {
        return { base64, tipo: 'image/jpeg', nombre: archivo.name.replace(/\.[^.]+$/, '') + '.jpg' };
      }
    }
    ancho = Math.max(1, Math.round(ancho * 0.75));
    alto = Math.max(1, Math.round(alto * 0.75));
  }
  throw new Error('La foto sigue siendo demasiado grande incluso reducida.');
}

export function leerBase64(archivo) {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result).split(',')[1] || '');
    lector.onerror = () => rechazar(new Error('No se ha podido leer el archivo.'));
    lector.readAsDataURL(archivo);
  });
}

const esEnlace = (s) => /^https:\/\/\S+$/i.test(String(s || '').trim());

/**
 * Subir un archivo a la carpeta de Drive de la app, o pegar un enlace de Drive.
 * carpeta: 'Documentos' | 'Facturas' | 'Manuales' | 'Fotos' | 'Privado'. solo: 'foto' limita a imágenes.
 * onSubido({ url, nombre }) recibe el enlace final. `url` es el valor actual (para mostrarlo).
 */
export function SubirArchivo({ carpeta, solo, etiqueta = 'Archivo', url, onSubido }) {
  const entrada = useRef(null);
  const [estado, setEstado] = useState({ fase: 'quieto', error: '', nombre: '' });
  const [enlace, setEnlace] = useState('');
  const [verEnlace, setVerEnlace] = useState(false);
  const ocupado = estado.fase === 'subiendo';
  const aceptar = solo === 'foto' ? 'image/*' : 'image/*,application/pdf';

  const elegido = async (e) => {
    const archivo = e.currentTarget.files && e.currentTarget.files[0];
    e.currentTarget.value = '';
    if (!archivo) return;
    const esPdf = archivo.type === 'application/pdf';
    const esImagen = archivo.type.startsWith('image/');
    if (!esImagen && !(esPdf && solo !== 'foto')) {
      setEstado({ fase: 'error', error: solo === 'foto' ? 'Elige una foto.' : 'Solo se pueden subir fotos y PDF.', nombre: '' });
      return;
    }
    if (esPdf && archivo.size > MAX_BYTES) {
      setEstado({ fase: 'error', nombre: '',
        error: `Este PDF pesa ${Math.round(archivo.size / 1024)} KB y el servidor admite hasta ${Math.round(MAX_BYTES / 1024)} KB. Súbelo a Drive y pega aquí su enlace.` });
      setVerEnlace(true);
      return;
    }
    setEstado({ fase: 'subiendo', error: '', nombre: archivo.name });
    try {
      let datos;
      if (esPdf) datos = { base64: await leerBase64(archivo), tipo: 'application/pdf', nombre: archivo.name };
      else {
        try { datos = await comprimirFoto(archivo); } catch (err) {
          // Formatos que el navegador no sabe dibujar (p. ej. HEIC en un ordenador): no hay forma de reducirlos aquí.
          setEstado({ fase: 'error', nombre: '', error: `${err.message} Prueba con otra foto, o súbela a Drive y pega aquí el enlace.` });
          setVerEnlace(true);
          return;
        }
      }
      const r = await llamar('archivos.subir', { ...datos, carpeta }, { tiempoMaxMs: 60000 });
      setEstado({ fase: 'hecho', error: '', nombre: r.nombre || datos.nombre });
      onSubido({ url: r.url, nombre: r.nombre || datos.nombre });
    } catch (err) {
      const msg = err && err.red ? 'No hay conexión. Cuando vuelva, elige el archivo otra vez.' : (err && err.message) || 'No se ha podido subir el archivo.';
      setEstado({ fase: 'error', error: msg, nombre: '' });
      if (err && (err.code === 'archivo_grande' || err.code === 'archivos_no_disponible')) setVerEnlace(true);
    }
  };

  const usarEnlace = () => {
    const v = enlace.trim();
    if (!esEnlace(v)) { setEstado({ fase: 'error', error: 'Pega un enlace completo que empiece por https://.', nombre: '' }); return; }
    setEstado({ fase: 'hecho', error: '', nombre: '' });
    onSubido({ url: v, nombre: '' });
    setEnlace('');
  };

  return html`<div class="subida" aria-busy=${ocupado ? 'true' : 'false'}>
    <span class="campo__etiqueta">${etiqueta}</span>
    ${url && html`<p class="subida__actual"><${Icono} nombre="enlace" tam=${16} /><a href=${url} target="_blank" rel="noopener">Abrir en Drive</a>
      <${Boton} tipo="texto" icono="x" etiqueta="Quitar el archivo" onClick=${() => onSubido({ url: '', nombre: '' })} /></p>`}
    <div class="subida__acciones">
      <input ref=${entrada} type="file" accept=${aceptar} class="subida__entrada" hidden onChange=${elegido} />
      <${Boton} icono=${solo === 'foto' ? 'foto' : 'subir'} ocupado=${ocupado} disabled=${ocupado} onClick=${() => entrada.current && entrada.current.click()}>
        ${ocupado ? 'Subiendo…' : url ? 'Cambiar' : solo === 'foto' ? 'Elegir foto' : 'Subir archivo'}<//>
      <${Boton} tipo="texto" icono="enlace" onClick=${() => setVerEnlace((v) => !v)}>${verEnlace ? 'Ocultar el enlace' : 'Pegar enlace de Drive'}<//>
    </div>
    ${verEnlace && html`<div class="subida__enlace">
      <${Campo} etiqueta="Enlace de Drive" name=${`subida-enlace-${carpeta}`} type="url" value=${enlace} placeholder="https://drive.google.com/…"
        autocomplete="off" onInput=${(e) => setEnlace(e.currentTarget.value)} />
      <${Boton} onClick=${usarEnlace} disabled=${!enlace.trim()}>Usar este enlace<//>
    </div>`}
    ${estado.fase === 'hecho' && estado.nombre && html`<p class="texto-2" role="status">Subido: ${estado.nombre}.</p>`}
    ${estado.error && html`<p class="nota nota--aviso" role="alert"><${Icono} nombre="alerta" tam=${16} />${estado.error}</p>`}
  </div>`;
}
