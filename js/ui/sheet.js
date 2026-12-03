import { html, useEffect, useRef } from '../vendor/standalone.module.js';
import { Boton } from './controls.js';

let contador = 0;

/**
 * Panel inferior en móvil y diálogo centrado en escritorio, sobre <dialog> nativo:
 * el navegador atrapa el foco, Esc cierra y el foco vuelve al botón que lo abrió.
 */
export function Hoja({ abierta, titulo, onCerrar, children, pie }) {
  const ref = useRef(null);
  const idTitulo = useRef(`hoja-titulo-${++contador}`).current;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierta && !d.open) d.showModal();
    if (!abierta && d.open) d.close();
  }, [abierta]);

  const cancelar = (e) => { e.preventDefault(); onCerrar(); };
  const clicFuera = (e) => { if (e.target === ref.current) onCerrar(); };
  // Un cierre nativo que no pase por onCerrar (p. ej. un <form method="dialog">) avisa al padre.
  const cerrado = () => { if (abierta) onCerrar(); };

  return html`<dialog ref=${ref} class="hoja" aria-labelledby=${idTitulo} onCancel=${cancelar} onClick=${clicFuera} onClose=${cerrado}>
    ${abierta && html`<div class="hoja__panel">
      <div class="hoja__cabecera">
        <h2 id=${idTitulo}>${titulo}</h2>
        <${Boton} tipo="texto" icono="x" etiqueta="Cerrar" onClick=${onCerrar} />
      </div>
      <div class="hoja__cuerpo">
        ${children}
        ${pie && html`<div class="hoja__pie">${pie}</div>`}
      </div>
    </div>`}
  </dialog>`;
}
