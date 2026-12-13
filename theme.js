// A shared display setting for the map and its deadline matrix.
(() => {
  const page = document.documentElement;
  const toggle = document.getElementById('themeBtn');
  const meta = document.querySelector('meta[name="theme-color"]');
  function setTheme(theme) {
    const dark = theme !== 'light';
    page.setAttribute('data-theme', dark ? 'dark' : 'light');
    toggle.textContent = dark ? 'Светлая тема' : 'Тема Original';
    meta.setAttribute('content', dark ? '#090607' : '#f6f1e7');
  }
  let saved;
  try { saved = localStorage.getItem('vor_theme'); } catch {}
  setTheme(saved);
  toggle.addEventListener('click', () => {
    const next = page.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    if (window.vorMotion) window.vorMotion.changeTheme(() => setTheme(next));
    else setTheme(next);
    try { localStorage.setItem('vor_theme', next); } catch {}
  });
  window.addEventListener('storage', event => {
    if (event.key === 'vor_theme') setTheme(event.newValue);
  });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
  if (location.protocol === 'file:' && document.querySelector('a[href="./"]')) {
    document.querySelector('a[href="./"]').href = 'index.html';
  }
})();
