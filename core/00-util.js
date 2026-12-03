// Utilidades compartidas (Apps Script, Node y navegador). Sin APIs de plataforma.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.util = (function () {
  function AppError(code, message) {
    this.name = 'AppError';
    this.code = code;
    this.message = message || code;
    this.stack = (new Error(this.message)).stack;
  }
  AppError.prototype = Object.create(Error.prototype);
  AppError.prototype.constructor = AppError;

  function assert(cond, code, message) {
    if (!cond) throw new AppError(code, message);
  }

  function median(nums) {
    var xs = (nums || []).filter(function (n) { return typeof n === 'number' && !isNaN(n); })
      .slice().sort(function (a, b) { return a - b; });
    if (!xs.length) return null;
    var mid = Math.floor(xs.length / 2);
    return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
  }

  function parseIsoDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
    assert(m, 'datos_invalidos', 'Fecha no válida: ' + iso);
    return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  }

  function fromUtcMs(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }

  function addDays(iso, n) {
    return fromUtcMs(parseIsoDate(iso) + n * 86400000);
  }

  function daysBetween(a, b) {
    return Math.round((parseIsoDate(b) - parseIsoDate(a)) / 86400000);
  }

  function isoDate(date, tz) {
    var parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz || 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(date || new Date());
    var get = function (type) {
      for (var i = 0; i < parts.length; i++) if (parts[i].type === type) return parts[i].value;
      return '';
    };
    return get('year') + '-' + get('month') + '-' + get('day');
  }

  function normalizeText(s) {
    if (s === null || s === undefined) return '';
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }

  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
    'septiembre', 'octubre', 'noviembre', 'diciembre'];

  /** 'YYYY-MM-DD' → «28 de noviembre» (para textos de avisos). Devuelve el texto tal cual si no es una fecha. */
  function fechaTexto(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    return Number(m[3]) + ' de ' + MESES[Number(m[2]) - 1];
  }

  return {
    AppError: AppError,
    fechaTexto: fechaTexto,
    assert: assert,
    median: median,
    addDays: addDays,
    daysBetween: daysBetween,
    isoDate: isoDate,
    normalizeText: normalizeText
  };
})();
