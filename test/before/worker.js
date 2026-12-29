/* What the worker did in the version before the city update (71e7c46), below its
   list of files. It is still on phones, and it is what brings the next version
   in, so test/update.mjs starts from it. Not to be changed. */

/* A version is installed whole or not at all. It goes into a cache of its own,
   and each file is checked against its hash, so nothing from another build can
   slip in. If anything is missing the install fails and the version in use
   carries on, its cache untouched. What did arrive is kept for the next try. */
const TRIES = 3; // a phone drops the odd request

/* A file that has not changed is already on the phone, in the version in use:
   the pictures are most of the game and rarely change. */
async function carried(url, integrity) {
  for (const name of await caches.keys()) {
    const res = name !== CACHE && (await (await caches.open(name)).match(url));
    if (!res) continue;
    const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer()));
    if (`sha256-${btoa(String.fromCharCode(...sum))}` === integrity) return res;
  }
  return null;
}

async function fetchMissing(cache) {
  const got = await Promise.allSettled(
    Object.entries(PRECACHE).map(async ([url, integrity]) => {
      if (await cache.match(url)) return;
      const res = (await carried(url, integrity)) || (await fetch(url, { cache: 'reload', integrity }));
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      await cache.put(url, res);
    })
  );
  return got.find((g) => g.status === 'rejected')?.reason;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      let missed;
      for (let n = 0; n < TRIES; n++) if (!(missed = await fetchMissing(cache))) break;
      if (missed) throw missed;
      // No skipWaiting here: a page still running the old files keeps the old
      // cache until it is closed, or until it asks. See main.js. The exception
      // is the first worker published, whose caches have no `whole-` to their
      // name: it goes on writing new files in among the old, so it is replaced
      // as soon as there is something whole to replace it with.
      if ((await caches.keys()).some((k) => k.startsWith('deepwater-'))) await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch cross-origin

  event.respondWith(
    (async () => {
      const hit = await caches.match(req, { cacheName: CACHE, ignoreSearch: true });
      if (hit) return hit;
      // Not one of ours, so it is fetched and never kept.
      try {
        return await fetch(req);
      } catch (err) {
        // Navigation offline with nothing cached for this exact URL: fall
        // back to the app shell so a deep link still boots the game.
        if (req.mode === 'navigate') {
          const shell = await caches.match('./index.html', { cacheName: CACHE });
          if (shell) return shell;
        }
        return new Response('Offline and not cached.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain' },
        });
      }
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    event.waitUntil(
      (async () => {
        // Only for a page on its own: any other would go on running the old
        // files with the new ones answering it.
        const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (pages.length < 2) await self.skipWaiting();
      })()
    );
  }
  if (event.data === 'VERSION') {
    event.source?.postMessage({ type: 'VERSION', version: VERSION });
  }
});
