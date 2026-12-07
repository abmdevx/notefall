// Runs before first paint (classic script) so there is no theme flash.
(function () {
  var mode = 'system';
  try { mode = localStorage.getItem('notefall.theme') || 'system'; } catch (e) { /* ignore */ }
  var light = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  document.documentElement.dataset.theme = mode === 'light' || mode === 'dark' ? mode : (light ? 'light' : 'dark');
})();
