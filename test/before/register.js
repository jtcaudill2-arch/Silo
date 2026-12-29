// How the page moved to a new version then: from src/main.js of the same commit. Not to be changed.
function registerServiceWorker(atDoor) {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const tell = () => toast('A new version is ready. Close and reopen the game to get it.', 'good');
  let switching = false;
  const offer = (worker) => {
    if (!sw.controller) return; // the first install is not news to anybody
    if (!atDoor()) return tell();
    switching = true;
    worker.postMessage('SKIP_WAITING');
  };
  const watch = (worker) =>
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') offer(worker);
    });
  const register = async () => {
    try {
      const reg = await sw.register('./sw.js', { scope: './' });
      if (reg.waiting) offer(reg.waiting);
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      // Browsers look for a new version when they please, and a game left open on
      // a phone for days is never opened again. So it asks: now, and on coming back.
      let asked = 0;
      const ask = () => {
        if (document.visibilityState !== 'visible' || Date.now() - asked < BAL.screen.updateMs) return;
        asked = Date.now();
        reg.update().catch(() => {}); // no signal
      };
      if (sw.controller) ask();
      document.addEventListener('visibilitychange', ask);
    } catch (err) {
      // Not fatal: the game runs fine without offline caching.
      console.warn('[sw] registration failed:', err);
    }
  };
  // After the page's own files, so it never competes with them.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });

  let hadController = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!hadController) hadController = true;
    else if (switching || atDoor()) location.reload();
    else tell();
  });
}
