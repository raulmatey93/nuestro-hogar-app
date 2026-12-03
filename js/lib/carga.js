/**
 * Qué mostrar en un bloque que se llena con la réplica.
 * Una lista vacía solo es «vacía» si ya hubo alguna sincronización buena (`ultima`);
 * antes de eso puede estar llegando ('cargando') o haber fallado ('error' / 'sin_sesion').
 * @param {boolean} hayDatos
 * @param {{estado: string, ultima: string|null}} sync  lo que da useEstadoSync()
 * @returns {'datos'|'cargando'|'error'|'sin_sesion'|'vacio'}
 */
export function faseCarga(hayDatos, sync) {
  if (hayDatos) return 'datos';
  if (sync.ultima) return 'vacio';
  if (sync.estado === 'ok' || sync.estado === 'sincronizando') return 'cargando';
  if (sync.estado === 'sin_sesion') return 'sin_sesion';
  return 'error';
}
