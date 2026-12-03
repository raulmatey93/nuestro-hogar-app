// Datos iniciales de arranque: categorías de gasto y productos sugeridos.
// Sin datos de la familia ni precios. Ids deterministas para que sembrar dos veces no duplique.
var NH = (typeof NH !== 'undefined') ? NH : {};

NH.seeds = (function () {
  function slug(s) {
    return NH.util.normalizeText(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  var CATEGORIAS = [
    ['Supermercado', 'variable'], ['Bebé', 'variable'], ['Hogar y mantenimiento', 'variable'],
    ['Piscina', 'variable'], ['Suministros', 'fijo'], ['Seguros', 'fijo'],
    ['Impuestos y tasas', 'fijo'], ['Transporte', 'variable'], ['Salud', 'variable'],
    ['Ocio', 'variable'], ['Ropa', 'variable'], ['Suscripciones', 'fijo'], ['Otros', 'variable']
  ];

  var PRODUCTOS = [
    ['Leche', 'Lácteos', 'l'], ['Huevos', 'Despensa', 'docena'], ['Pan', 'Panadería', 'ud'],
    ['Aceite de oliva', 'Despensa', 'l'], ['Detergente', 'Limpieza', 'ud'],
    ['Papel higiénico', 'Higiene', 'paquete'], ['Productos de limpieza', 'Limpieza', 'ud'],
    ['Pañales', 'Bebé', 'paquete'], ['Toallitas', 'Bebé', 'paquete'],
    ['Cloro', 'Piscina', 'kg'], ['Reductor de pH', 'Piscina', 'kg']
  ];

  function categorias() {
    return CATEGORIAS.map(function (c) {
      return { id: 'cat-' + slug(c[0]), nombre: c[0], tipo: c[1], presupuestoMensual: null, palabrasClave: [] };
    });
  }

  function productosSugeridos() {
    return PRODUCTOS.map(function (p) {
      return { id: 'prod-' + slug(p[0]), nombre: p[0], categoria: p[1], unidad: p[2] };
    });
  }

  return { categorias: categorias, productosSugeridos: productosSugeridos };
})();
