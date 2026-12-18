(function () {
  try {
    var t = localStorage.getItem('vinteo_ops_theme_v1');
    if (t === 'dark' || t === 'light') {
      document.documentElement.setAttribute('data-theme', t);
    }
  } catch (e) {}
})();
