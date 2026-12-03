// Tarjeta «Hoy» de Hoy: hasta 5 tareas con fecha de hoy o vencidas, completables con un toque.
import { html, useMemo } from '../vendor/standalone.module.js';
import { Icono } from '../ui/icons.js';
import { useTabla } from '../store.js';
import { completarTarea, nombreResponsable, useAdultos, useAusencia, useDeshacer } from './tareas-comun.js';

export function TarjetaTareas({ hoyIso }) {
  const tareas = useTabla('Tareas');
  const adultos = useAdultos();
  const ausencia = useAusencia();
  const [aviso, mostrar] = useDeshacer();
  const lista = useMemo(() => globalThis.NH.tareas.paraHoy(tareas, hoyIso, { ausencia }), [tareas, hoyIso, ausencia]);

  // Al completar la última, la tarjeta se va pero el «Deshacer» sigue disponible.
  if (lista.length === 0) return aviso;

  const NH = globalThis.NH;
  const hecho = (t) => mostrar(`Hecha: ${t.titulo}`, completarTarea(t, hoyIso));
  return html`<section class="bloque" aria-labelledby="hoy-tareas-titulo">
    <div class="bloque__cabecera">
      <h2 id="hoy-tareas-titulo">Hoy</h2>
      <a class="btn btn--texto" href="#/agenda/tareas">Todas las tareas</a>
    </div>
    <ul class="filas">
      ${lista.map((t) => {
        const plazo = t.fecha < hoyIso ? NH.tareas.textoPlazo(t.fecha, hoyIso) : '';
        return html`<li class="tarea-fila">
          <button type="button" class="tarea-fila__hecho" aria-label=${`Hecha: ${t.titulo}`} onClick=${() => hecho(t)}>
            <${Icono} nombre="circulo" tam=${24} /></button>
          <div class="tarea-fila__cuerpo tarea-fila__cuerpo--texto">
            <span class="fila__principal">
              <span class="fila__titulo">${t.prioridad === 'urgente' && html`<span class="marca-urgente">urgente</span> `}${t.titulo}</span>
              <span class="tarea-fila__meta">
                ${plazo && html`<span class="tarea-fila__vencida">${plazo}</span>`}
                <span>${nombreResponsable(t.responsable, adultos)}</span>
              </span>
            </span>
          </div>
        </li>`;
      })}
    </ul>
    ${aviso}
  </section>`;
}
