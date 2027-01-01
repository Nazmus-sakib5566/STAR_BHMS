// Light and night mode. Loaded in the head, before the page is drawn, so the page never flashes in the wrong colours.
// The choice is kept in this browser; the colours themselves are in style.css as light-dark(light, night).
(() => {
  const KEY = 'star-mode';
  const root = document.documentElement;
  const show = (mode) => { root.dataset.mode = mode === 'dark' ? 'dark' : 'light'; };
  const saved = () => {
    try { return localStorage.getItem(KEY); } catch { return null; } // storage can be switched off
  };
  show(saved());

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.mode-button')) return;
    const mode = root.dataset.mode === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, mode); } catch { /* works for this page only */ }
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return show(mode);
    const change = document.startViewTransition(() => show(mode)); // soft change from one to the other
    change.ready.catch(() => {});
    change.finished.catch(() => {});
  });
  // other open tabs follow
  window.addEventListener('storage', (event) => { if (event.key === KEY) show(event.newValue); });
})();
