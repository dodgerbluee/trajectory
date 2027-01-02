/*
 * Gets the app going again when its main script can't be loaded: the copy a browser keeps for
 * offline use can hold the page of one version and the scripts of another, which shows nothing.
 * It forgets that copy and loads the page again from the server. Saved records and photos stay.
 *
 * The page loads this first, to listen. The server also sends it in place of a main script it no
 * longer has, for browsers that kept a page from before this file. It then starts at once.
 */
(function () {
  var TRIED = 'recovered-at';

  async function recover() {
    try {
      // Once a minute at most, so that a server with a real problem is not asked in a loop
      if (Date.now() - Number(sessionStorage.getItem(TRIED)) < 60000) return;
      // Without a connection the offline copy is all there is
      if (!(await fetch('/healthz', { cache: 'no-store' })).ok) return;
      sessionStorage.setItem(TRIED, String(Date.now()));
      if ('serviceWorker' in navigator) {
        var workers = await navigator.serviceWorker.getRegistrations();
        await Promise.all(workers.map(function (worker) { return worker.unregister(); }));
      }
      if ('caches' in window) {
        var names = await caches.keys();
        await Promise.all(names.filter(function (name) { return name.includes('precache'); }).map(function (name) { return caches.delete(name); }));
      }
      location.reload();
    } catch (error) {
      console.error('Could not load a fresh copy of the app', error);
    }
  }

  // Modules have no currentScript: this was sent in place of the main script
  if (!document.currentScript) {
    void recover();
    return;
  }
  // These errors don't bubble, so they are caught on the way down
  addEventListener('error', function (event) {
    if (event.target instanceof HTMLScriptElement && event.target.type === 'module') void recover();
  }, true);
})();
