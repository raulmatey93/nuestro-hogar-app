import { html, useState, useEffect } from '../vendor/standalone.module.js';
import { Boton, Campo } from '../ui/controls.js';
import { llamar } from '../api.js';
import * as db from '../db.js';
import { fijarActor, sincronizar } from '../store.js';
import { navegar } from '../router.js';
import {
  nombreDispositivo, mensajeError, emailValido, limpiarCodigo, codigoValido, guardarPaso, leerPaso, olvidarPaso,
} from '../lib/acceso.js';

const almacenSesion = () => { try { return globalThis.sessionStorage; } catch { return null; } };

/**
 * Pantalla completa de acceso en dos pasos: correo y código de 6 cifras.
 * No revela si un correo está autorizado: el servidor responde igual en ambos casos.
 */
export function Acceso({ caducada, alEntrar }) {
  const [recordado] = useState(() => leerPaso(almacenSesion()));
  const [paso, setPaso] = useState(recordado ? 'codigo' : 'email');
  const [email, setEmail] = useState(recordado || '');
  const [codigo, setCodigo] = useState('');
  const [dispositivo, setDispositivo] = useState(() => nombreDispositivo(navigator.userAgent, navigator.maxTouchPoints));
  const [error, setError] = useState('');
  const [nota, setNota] = useState(recordado ? 'Usa el último código que te llegó al correo, o pide otro.' : '');
  const [ocupado, setOcupado] = useState(false);

  // Al cambiar de paso el foco va al primer campo.
  useEffect(() => {
    const campo = document.getElementById(paso === 'email' ? 'campo-email' : 'campo-codigo');
    if (campo) campo.focus();
  }, [paso]);

  const pedirCodigo = async (e, otro = false) => {
    if (e) e.preventDefault();
    if (ocupado) return;
    if (!emailValido(email)) { setError('Escribe tu correo completo, con la @ y el dominio.'); return; }
    setOcupado(true);
    setError('');
    try {
      await llamar('auth.requestCode', { email: email.trim() });
      setNota(otro ? 'Si este email está autorizado, te hemos enviado otro código.' : 'Si este email está autorizado, te hemos enviado un código.');
      setCodigo('');
      guardarPaso(almacenSesion(), email.trim());
      setPaso('codigo');
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setOcupado(false);
    }
  };

  const entrar = async (e) => {
    e.preventDefault();
    if (ocupado) return;
    if (!codigoValido(codigo)) { setError('El código tiene 6 cifras. Revisa el correo.'); return; }
    setOcupado(true);
    setError('');
    try {
      const r = await llamar('auth.verifyCode', { email: email.trim(), codigo, dispositivo: dispositivo.trim() });
      await db.guardar('token', r.token);
      olvidarPaso(almacenSesion());
      fijarActor(r.personaId);
      sincronizar();
      navegar('/hoy', { reemplazar: true });
      alEntrar();
    } catch (err) {
      setError(mensajeError(err));
      setOcupado(false);
    }
  };

  const cambiarCorreo = () => { olvidarPaso(almacenSesion()); setPaso('email'); setError(''); setNota(''); };

  return html`<main class="acceso" id="principal">
    <div class="acceso__caja">
      <header class="acceso__cabecera">
        <h1>Nuestro Hogar</h1>
        <p class="texto-2">${paso === 'email' ? 'Entra con tu correo.' : 'Escribe el código que te hemos enviado.'}</p>
      </header>
      ${caducada && paso === 'email' && html`<p class="acceso__nota acceso__nota--aviso" role="status">Tu sesión ha caducado. Vuelve a entrar con tu correo.</p>`}
      ${paso === 'email' ? html`<form class="acceso__form" onSubmit=${pedirCodigo} noValidate>
        <${Campo} etiqueta="Correo electrónico" name="email" type="email" inputmode="email" autocomplete="email"
          autocapitalize="off" spellcheck=${false} value=${email} error=${error}
          onInput=${(e) => { setEmail(e.currentTarget.value); setError(''); }} />
        <${Boton} tipo="primario" type="submit" ancho ocupado=${ocupado} disabled=${ocupado}>Enviar código<//>
      </form>` : html`<form class="acceso__form" onSubmit=${entrar} noValidate>
        <p class="acceso__nota" role="status">${nota}</p>
        <p class="acceso__correo texto-2">Correo: <strong>${email.trim()}</strong></p>
        <${Campo} etiqueta="Código de 6 cifras" name="codigo" inputmode="numeric" autocomplete="one-time-code"
          pattern="[0-9]*" value=${codigo} error=${error}
          onInput=${(e) => {
            // Sin maxlength (cortaría « 123456» al pegar): se limpia y se escribe de vuelta, que Preact no repinta si el valor no cambia.
            const limpio = limpiarCodigo(e.currentTarget.value);
            e.currentTarget.value = limpio;
            setCodigo(limpio);
            setError('');
          }} />
        <${Campo} etiqueta="Nombre de este dispositivo" name="dispositivo" autocomplete="off" maxlength="60"
          ayuda="Así lo verás en Ajustes, por si algún día quieres quitarle el acceso."
          value=${dispositivo} onInput=${(e) => setDispositivo(e.currentTarget.value)} />
        <${Boton} tipo="primario" type="submit" ancho ocupado=${ocupado} disabled=${ocupado}>Entrar<//>
        <div class="acceso__secundarias">
          <${Boton} tipo="texto" disabled=${ocupado} onClick=${(e) => pedirCodigo(e, true)}>Pedir otro código<//>
          <${Boton} tipo="texto" disabled=${ocupado} onClick=${cambiarCorreo}>Cambiar de correo<//>
        </div>
      </form>`}
    </div>
  </main>`;
}
