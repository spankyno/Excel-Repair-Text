// Tema inicial antes de pintar, para evitar el fogonazo claro/oscuro.
(function () {
  var theme = 'dark';
  try {
    var saved = localStorage.getItem('excel-repair-text-tema');
    if (saved === 'light' || saved === 'dark') theme = saved;
    else if (window.matchMedia('(prefers-color-scheme: light)').matches) theme = 'light';
  } catch (e) {
    // Sin almacenamiento: se queda el tema oscuro por defecto.
  }
  document.documentElement.dataset.theme = theme;
})();
