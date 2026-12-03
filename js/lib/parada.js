// Parada de la sincronización antes de borrar los datos del dispositivo (cierre de sesión).
// Tras detener(), la ronda en curso termina sin escribir nada y no se lanzan rondas nuevas.
export function crearParada(esperaMax = 3000) {
  let detenido = false;
  let enCurso = null;
  return {
    get detenido() { return detenido; },
    /** Envuelve `persistir`: tras detener() no escribe. */
    persistir: (fn) => (estado) => (detenido ? Promise.resolve() : fn(estado)),
    /** Envuelve la sincronización: recuerda la ronda en curso y no arranca ninguna tras detener(). */
    sincronizar: (fn) => () => {
      if (detenido) return Promise.resolve();
      enCurso = fn();
      return enCurso;
    },
    /** Marca la parada y espera (con tope) a que acabe la ronda en curso. */
    async detener() {
      detenido = true;
      const ronda = enCurso;
      if (!ronda) return;
      let t;
      await Promise.race([ronda.catch(() => {}), new Promise((r) => { t = setTimeout(r, esperaMax); })]);
      clearTimeout(t);
    },
  };
}
