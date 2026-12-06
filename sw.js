/* Pustak service worker
   1. Caches the app shell so the app opens offline.
   2. Proxies ./stream/<driveFileId> to the Google Drive API, adding the
      sign-in token, so <audio>, <img> and fetch() can stream Drive files
      (with seeking via Range requests).
   3. Serves books saved for offline from the "pustak-books" cache. */

const SHELL = 'pustak-shell-v18';
const BOOKS = 'pustak-books';
const SHELL_FILES = [
  './', './index.html', './app.js', './reader.js', './moon.js', './ai.js', './dict.js', './import.js', './cover.js', './keys.js', './recs.js', './find.js', './discover.js', './challenges.js', './dict/index.json', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png',
  './vendor/epub.min.js', './vendor/jszip.min.js', './vendor/pdf.min.js', './vendor/pdf.worker.min.js'
];

let TOKEN = null;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('pustak-shell') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'token') { TOKEN = e.data.token; idbSet('token', e.data.token); }
});

// tiny IndexedDB helper so the token survives the worker being restarted
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('pustak-sw', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbSet(k, v) { const db = await idb(); return new Promise(r => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = r; }); }
async function idbGet(k) { const db = await idb(); return new Promise(r => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); }

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // files shared to the installed app from Android's share sheet
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      const fd = await e.request.formData(); const c = await caches.open('pustak-share'); let i = 0;
      for (const f of fd.getAll('files')) if (f && f.name) await c.put(new Request('./shared/' + Date.now() + '-' + (i++)), new Response(f, { headers: { 'x-name': encodeURIComponent(f.name), 'content-type': f.type || 'application/octet-stream' } }));
      return Response.redirect('./index.html?shared=1', 303);
    })());
    return;
  }
  if (url.origin === location.origin && url.pathname.includes('/stream/')) {
    e.respondWith(stream(e.request, url));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // app shell: network first (so updates arrive), cache fallback
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request, { cache: 'no-cache' }); // skip the browser's 10-minute cache so fixes show up straight away
      if (r.ok) { const c = await caches.open(SHELL); c.put(e.request, r.clone()); }
      return r;
    } catch {
      return (await caches.match(e.request, { ignoreSearch: true })) || (await caches.match('./index.html'));
    }
  })());
});

async function stream(req, url) {
  const id = url.pathname.split('/stream/')[1].split('/')[0];
  const key = new Request(new URL('./stream/' + id, self.registration.scope).href);
  const range = req.headers.get('range');

  // 1) offline copy?
  const cache = await caches.open(BOOKS);
  const hit = (await cache.match(key)) || (await (await caches.open('pustak-tmp')).match(key));
  if (hit) return range ? rangeFrom(hit, range) : hit;

  // 2) Drive
  if (!TOKEN) TOKEN = await idbGet('token');
  const headers = { Authorization: 'Bearer ' + TOKEN };
  if (range) headers.Range = range;
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, { headers });
  if (r.status === 401) {
    const all = await self.clients.matchAll();
    all.forEach(c => c.postMessage({ type: 'auth-expired' }));
  }
  return r;
}

async function rangeFrom(resp, range) {
  const blob = await resp.blob();
  const size = blob.size;
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  let start = m && m[1] ? parseInt(m[1]) : 0;
  let end = m && m[2] ? parseInt(m[2]) : size - 1;
  if (m && !m[1] && m[2]) { start = size - parseInt(m[2]); end = size - 1; }
  end = Math.min(end, size - 1);
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': resp.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes'
    }
  });
}
