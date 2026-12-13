// Motion is optional. Links, fragments and browser history keep native navigation.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let entrance;
  let transition;

  function reveal(element) {
    entrance?.cancel();
    if (reduced.matches || !element?.animate) return;
    entrance = element.animate([
      {clipPath: 'polygon(0 0, 0 0, -60px 100%, 0 100%)'},
      {clipPath: 'polygon(0 0, calc(100% + 60px) 0, 100% 100%, 0 100%)'}
    ], {duration: 260, easing: 'cubic-bezier(.22,.65,.3,1)'});
  }

  function switchView(update) {
    if (reduced.matches) return update();
    if (!document.startViewTransition) {
      update();
      reveal(document.querySelector('main'));
      return;
    }
    transition = document.startViewTransition(update);
    // A second tab selection can supersede the first snapshot.
    transition.ready.catch(() => {});
  }

  window.vorTerminal = {switchView, reveal};
  reduced.addEventListener('change', () => {
    entrance?.cancel();
    transition?.skipTransition();
  });

  function firstVisit() {
    try {
      if (sessionStorage.getItem('vor_terminal_seen')) return false;
      sessionStorage.setItem('vor_terminal_seen', '1');
      return true;
    } catch {
      // Private browsing may disallow storage. Avoid restarting on internal links.
      const nav = performance.getEntriesByType('navigation')[0];
      return (!nav || nav.type === 'navigate') && !document.referrer.startsWith(new URL('.', location.href).href);
    }
  }

  function start() {
    const boot = document.createElement('button');
    boot.className = 'terminal-boot';
    boot.type = 'button';
    boot.setAttribute('aria-label', 'Пропустить заставку');
    boot.innerHTML = `
      <span class="gate" aria-hidden="true">
        <span class="shutter"><span class="boot-title">VOR <b>2026</b></span></span>
      </span>
      <span class="gate lower" aria-hidden="true">
        <span class="shutter"><span class="boot-caption"><span lang="ja">起動</span> / SYSTEM START</span></span>
      </span>
      <span class="boot-skip" aria-hidden="true">Пропустить</span>`;
    document.body.append(boot);
    const timeout = setTimeout(dismiss, 1850);
    function dismiss() {
      clearTimeout(timeout);
      boot.remove();
      window.removeEventListener('keydown', dismiss);
      window.removeEventListener('pagehide', dismiss);
      reduced.removeEventListener('change', dismiss);
    }
    boot.addEventListener('click', dismiss);
    boot.addEventListener('animationend', event => {
      if (event.animationName === 'shutter-open') dismiss();
    });
    window.addEventListener('keydown', dismiss);
    window.addEventListener('pagehide', dismiss);
    reduced.addEventListener('change', dismiss);
  }

  if (firstVisit()) {
    if (!reduced.matches) start();
  } else {
    // When cross-document transitions aren't available, reveal the arriving page.
    const arrive = event => {
      if (!event.viewTransition && performance.getEntriesByType('navigation')[0]?.type !== 'reload') {
        reveal(document.querySelector('main'));
      }
    };
    window.addEventListener('onpagereveal' in window ? 'pagereveal' : 'pageshow', arrive);
  }
})();
