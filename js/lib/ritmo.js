// Ritmo del sondeo en Compra: rápido mientras alguien la usa y lento si nadie la toca (una pestaña
// olvidada abierta no debe gastar la cuota diaria de lecturas del backend).
// Puro: el reloj y los temporizadores se inyectan para probarlo.
export function crearRitmo({ fijar, rapido = 10000, lento = 60000, reposoMs = 300000, ahora = () => Date.now(),
  programar = (f, ms) => setTimeout(f, ms), cancelar = (t) => clearTimeout(t) }) {
  let ultima = 0;
  let modo = null;
  let temporizador = null;

  function vigilar() {
    cancelar(temporizador);
    temporizador = programar(() => {
      const quedan = reposoMs - (ahora() - ultima);
      if (quedan > 0) { vigilar(); return; }
      modo = 'lento';
      fijar(lento);
    }, Math.max(1, reposoMs - (ahora() - ultima)));
  }

  return {
    /** Al abrir la pantalla: arranca rápido y empieza a contar el reposo. */
    iniciar() { ultima = ahora(); modo = 'rapido'; fijar(rapido); vigilar(); },
    /** Cualquier toque, tecla o escritura en la pantalla. Barato: solo anota la hora (y vuelve a rápido si hacía falta). */
    interaccion() {
      ultima = ahora();
      if (modo === 'lento') { modo = 'rapido'; fijar(rapido); vigilar(); }
    },
    /** Al salir de la pantalla. */
    parar() { cancelar(temporizador); temporizador = null; modo = null; fijar(lento); },
    get modo() { return modo; },
  };
}
