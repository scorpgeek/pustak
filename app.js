/* Pustak — core: state, sync, Google Drive, library, views, audio player */
'use strict';

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('storage full', e); } };
const dayKey = (d = new Date()) => d.toLocaleDateString('en-CA');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function fmtT(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
function fmtDur(sec) {
  sec = Math.round(sec || 0); const h = Math.floor(sec / 3600), m = Math.round(sec % 3600 / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
function ago(t) {
  const d = (Date.now() - t) / 1000;
  if (d < 90) return 'just now'; if (d < 3600) return Math.round(d / 60) + ' min ago';
  if (d < 86400) return Math.round(d / 3600) + ' h ago'; return Math.round(d / 86400) + ' days ago';
}
function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
let toastT;
function toast(msg, opt = {}) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (opt.action ? ` &nbsp;<button class="btn sm pri" id="toastAct">${esc(opt.action)}</button>` : '');
  t.classList.remove('hide');
  if (opt.action) $('#toastAct').onclick = () => { t.classList.add('hide'); opt.fn(); };
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hide'), opt.ms || (opt.action ? 7000 : 2400));
}
function sheet(html, onMount) {
  $('#sheet').innerHTML = '<div class="grab"></div>' + html;
  $('#sheetWrap').classList.remove('hide');
  if (onMount) onMount($('#sheet'));
}
function closeSheet() { $('#sheetWrap').classList.add('hide'); $('#sheet').innerHTML = ''; }
$('#sheetWrap').addEventListener('click', e => { if (e.target.id === 'sheetWrap') closeSheet(); });
function md(s) { // tiny markdown → html for AI output
  return esc(s).replace(/^### (.*)$/gm, '<h4>$1</h4>').replace(/^## (.*)$/gm, '<h4>$1</h4>').replace(/^# (.*)$/gm, '<h4>$1</h4>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])[*_]([^*_\n]+?)[*_](?=[\s.,)!?:;]|$)/gm, '$1<i>$2</i>').replace(/^\s*[-*] (.*)$/gm, '• $1');
}

/* ---------- IndexedDB (covers, epub locations) ---------- */
const IDB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('pustak', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { this.db = r.result; res(this.db); }; r.onerror = () => rej(r.error);
    });
  },
  async get(k) { const db = await this.open(); return new Promise(r => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); },
  async set(k, v) { const db = await this.open(); return new Promise(r => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => r(); t.onerror = () => r(); }); },
  async del(k) { const db = await this.open(); return new Promise(r => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = () => r(); }); },
  async all(prefix) {
    const db = await this.open(); return new Promise(r => {
      const out = {}; const c = db.transaction('kv').objectStore('kv').openCursor();
      c.onsuccess = () => { const cur = c.result; if (!cur) return r(out); if (String(cur.key).startsWith(prefix)) out[cur.key] = cur.value; cur.continue(); };
      c.onerror = () => r(out);
    });
  }
};

/* ---------- state ---------- */
const DEVICE = load('pustak.device') || uid(); store('pustak.device', DEVICE);
// S = synced across devices (Drive appData). CFG = this device only. LIB = library index cache.
let S = load('pustak.state', null) || {};
S = Object.assign({ v: 1, progress: {}, bookmarks: {}, highlights: [], words: [], bt: {}, coverMeta: {}, links: {}, ratings: {}, want: [], notFor: {}, hours: {}, stats: {}, act: {}, chal: {}, meta: {}, durs: {}, ai: {}, deleted: {}, settings: {}, settingsAt: 0, updated: 0 }, S);
S.settings = Object.assign({ speed: 1, goal: 30, theme: 'light', fs: 100, font: 'publisher', lh: 1.5, margin: 1, flow: 'paginated', spread: true, justify: true, bright: 100, pdfZoom: 1, autoTurn: 0, tapPrevLeft: true, ttsRate: 1, ttsVoice: '' }, S.settings);
let CFG = Object.assign({ clientId: '', rootId: '', rootName: '', aiProvider: 'gemini', aiKey: '', aiModel: 'gemini-2.5-flash', aiBase: '', handle: '', skipB: 30, skipF: 30, lastSync: 0 }, load('pustak.cfg', {}));
let LIB = load('pustak.lib', { books: [], scanned: 0 });
let OFF = new Set(load('pustak.off', []));
const COVERS = {}; // bookId -> dataURL
let LOCAL = {};    // local file id -> File

function saveCfg() { store('pustak.cfg', CFG); }
function saveLib() { store('pustak.lib', LIB); }
function saveOff() { store('pustak.off', [...OFF]); }
let syncTimer;
function saveState(sync = true) {
  S.updated = Date.now(); store('pustak.state', S);
  if (sync) { clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), 15000); }
}
function setSetting(k, v) { S.settings[k] = v; S.settingsAt = Date.now(); saveState(); }
function bookById(id) { return LIB.books.find(b => b.id === id); }
function meta(b) { const m = S.meta[b.id] || {}; return { title: m.title || b.title, author: m.author || b.author }; }
function prog(id) { return S.progress[id] || null; }

/* ---------- stats ticker ---------- */
let lastAct = Date.now();
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true, capture: true }));
function addStat(kind, sec) {
  const d = dayKey(); S.stats[d] = S.stats[d] || {}; const me = S.stats[d][DEVICE] = S.stats[d][DEVICE] || { read: 0, listen: 0 };
  me[kind] += sec;
}
function dayTotals(d) {
  const o = S.stats[d] || {}; let read = 0, listen = 0;
  for (const k in o) { read += o[k].read || 0; listen += o[k].listen || 0; }
  return { read, listen };
}
// per-day activity for challenges: seconds per book, plus early-morning (before 9) and night (after 9 pm) seconds
function addAct(id, kind) {
  const d = dayKey(), h = new Date().getHours(); const a = S.act[d] = S.act[d] || {};
  a[id] = (a[id] || 0) + 1; if (h < 9) a._am = (a._am || 0) + 1; if (h >= 21) a._pm = (a._pm || 0) + 1;
}
let tick = 0;
setInterval(() => {
  let any = false;
  const au = $('#audio');
  if (P.book && !au.paused) { addStat('listen', 1); any = true; S.bt[P.book.id] = (S.bt[P.book.id] || 0) + 1; addAct(P.book.id, 'L'); }
  if (window.R && R.b && !document.hidden && Date.now() - lastAct < 180000) { addStat('read', 1); any = true; S.bt[R.b.id] = (S.bt[R.b.id] || 0) + 1; addAct(R.b.id, 'R'); }
  if (any) { const hr = S.hours[DEVICE] = S.hours[DEVICE] || new Array(24).fill(0); hr[new Date().getHours()]++; }
  if (any && ++tick % 30 === 0) saveState();
}, 1000);

/* ---------- Google auth ---------- */
const SCOPES = 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata';
let TOK = load('pustak.tok', { token: null, exp: 0 });
let tokenClient = null, authWaiters = [], refreshing = false;
function tokenOK() { return TOK.token && Date.now() < TOK.exp; }
function postToken() {
  if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'token', token: TOK.token });
}
async function waitGIS() { for (let i = 0; i < 100 && !(window.google && google.accounts && google.accounts.oauth2); i++) await sleep(100); return !!(window.google && google.accounts && google.accounts.oauth2); }
async function initAuth() {
  if (!CFG.clientId || !(await waitGIS())) return false;
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CFG.clientId, scope: SCOPES, callback: r => {
      refreshing = false;
      if (r.error) { authWaiters.forEach(w => w.rej(r)); authWaiters = []; return; }
      TOK = { token: r.access_token, exp: Date.now() + (Number(r.expires_in || 3600) - 120) * 1000 };
      store('pustak.tok', TOK); postToken(); CFG.signedIn = true; saveCfg(); renderSync();
      authWaiters.forEach(w => w.res()); authWaiters = [];
    },
    error_callback: e => { refreshing = false; authWaiters.forEach(w => w.rej(e)); authWaiters = []; }
  });
  return true;
}
function signIn(prompt = '') {
  return new Promise(async (res, rej) => {
    if (!tokenClient && !(await initAuth())) return rej(new Error('Add your Google Client ID in Settings first.'));
    authWaiters.push({ res, rej }); refreshing = true;
    tokenClient.requestAccessToken({ prompt });
  });
}
// Refresh quietly on the next tap when the token is close to expiring (taps count as a user gesture for the popup).
let lastRefreshTry = 0;
addEventListener('pointerdown', () => {
  if (CFG.signedIn && tokenClient && !refreshing && TOK.exp - Date.now() < 6 * 60000 && Date.now() - lastRefreshTry > 90000 && (lastRefreshTry = Date.now())) signIn('').then(() => { if (P.needResume) P.resumeAfterAuth(); }).catch(() => { });
}, { capture: true });
if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', e => {
  if (e.data && e.data.type === 'auth-expired') { TOK.exp = 0; toast('Google sign-in expired', { action: 'Reconnect', fn: () => signIn('').then(() => P.needResume && P.resumeAfterAuth()) }); }
});
async function gapi(path, opt = {}) {
  if (!tokenOK()) await signIn('');
  const r = await fetch(path.startsWith('http') ? path : 'https://www.googleapis.com/drive/v3/' + path, Object.assign({}, opt, { headers: Object.assign({ Authorization: 'Bearer ' + TOK.token }, opt.headers || {}) }));
  if (r.status === 401) { TOK.exp = 0; throw new Error('auth'); }
  if (!r.ok) throw new Error('Drive error ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return r;
}

/* ---------- file access (Drive / local) ---------- */
function swReady() { return !!(navigator.serviceWorker && navigator.serviceWorker.controller); }
async function fileURL(f) {
  if (f.local) { const file = LOCAL[f.id]; if (!file) throw new Error('local-missing'); return URL.createObjectURL(file); }
  if (swReady() || OFF.has(f.id)) { if (!tokenOK() && !OFF.has(f.id)) await signIn(''); postToken(); return './stream/' + f.id; }
  const r = await gapi(`files/${f.id}?alt=media`); return URL.createObjectURL(await r.blob());
}
async function fileBuffer(f) {
  if (f.local) { const file = LOCAL[f.id]; if (!file) throw new Error('local-missing'); return file.arrayBuffer(); }
  if (swReady()) {
    if (!tokenOK() && !OFF.has(f.id)) await signIn(''); postToken();
    const r = await fetch('./stream/' + f.id); if (r.ok) return r.arrayBuffer();
    if (r.status === 401) { await signIn(''); postToken(); const r2 = await fetch('./stream/' + f.id); if (r2.ok) return r2.arrayBuffer(); }
  }
  return (await gapi(`files/${f.id}?alt=media`)).arrayBuffer();
}

/* ---------- library scanning ---------- */
const AUDIO_EXT = /\.(mp3|m4a|m4b|aac|ogg|oga|opus|wav|flac|mp4)$/i;
const IMG_EXT = /\.(jpe?g|png|webp)$/i;
const BOOK_EXT = /\.(epub|pdf)$/i;
const natSort = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
// Audiobook folders are usually "Author - Title"; ebook files (Calibre style) usually "Title - Author".
function parseName(name, titleFirst) {
  let n = name.replace(/\.(epub|pdf|mp3|m4a|m4b|aac|ogg|opus|wav|flac|mp4)$/i, '').replace(/[_]+/g, ' ').replace(/\s*[\[(](unabridged|audiobook|retail|epub|pdf)[\])]\s*/ig, ' ').trim();
  const parts = n.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) return titleFirst ? { title: parts.slice(0, -1).join(' - ').trim(), author: parts[parts.length - 1].trim() } : { author: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  const by = n.split(/\s+by\s+/i);
  if (by.length === 2) return { title: by[0].trim(), author: by[1].trim() };
  return { title: n, author: '' };
}
function pickCover(imgs, base) {
  if (!imgs.length) return null;
  const pref = imgs.find(i => base && i.name.replace(/\.[^.]+$/, '').toLowerCase() === base.toLowerCase()) ||
    imgs.find(i => /^(cover|folder|front)\./i.test(i.name)) || imgs[0];
  return pref;
}
// Turns a list of folders [{id,name,path,files:[{id,name,size,mime,mod}]}] into books
function buildBooks(folders, local) {
  const books = [];
  for (const fo of folders) {
    const audio = fo.files.filter(f => AUDIO_EXT.test(f.name));
    const imgs = fo.files.filter(f => IMG_EXT.test(f.name));
    const m4b = audio.filter(f => /\.m4b$/i.test(f.name));
    const rest = audio.filter(f => !/\.m4b$/i.test(f.name));
    for (const f of m4b) {
      const base = f.name.replace(/\.[^.]+$/, ''); const p = parseName(f.name);
      const c = pickCover(imgs, base);
      books.push({ id: f.id, type: 'audio', ...p, files: [f], coverId: c && c.id, local, size: f.size || 0, mod: f.mod, path: fo.path });
    }
    if (rest.length) {
      rest.sort(natSort);
      const p = parseName(fo.name || rest[0].name); const c = pickCover(imgs);
      books.push({ id: fo.id, type: 'audio', ...p, files: rest, coverId: c && c.id, local, size: rest.reduce((a, f) => a + (+f.size || 0), 0), mod: rest.map(f => f.mod).sort().pop(), path: fo.path });
    }
    for (const f of fo.files.filter(f => BOOK_EXT.test(f.name))) {
      const base = f.name.replace(/\.[^.]+$/, ''); const c = imgs.find(i => i.name.replace(/\.[^.]+$/, '').toLowerCase() === base.toLowerCase());
      books.push({ id: f.id, type: /\.pdf$/i.test(f.name) ? 'pdf' : 'epub', ...parseName(f.name, true), files: [f], coverId: c && c.id, local, size: +f.size || 0, mod: f.mod, path: fo.path });
    }
  }
  return books;
}
async function driveListAll(q, fields) {
  let out = [], pageToken = '';
  do {
    const r = await (await gapi(`files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('nextPageToken,files(' + fields + ')')}&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true${pageToken ? '&pageToken=' + pageToken : ''}`)).json();
    out = out.concat(r.files || []); pageToken = r.nextPageToken || '';
  } while (pageToken);
  return out;
}
let scanning = false;
async function scanDrive() {
  if (!CFG.rootId && !CFG.importId) { toast('Choose your Books folder in Settings first'); go('settings'); return; }
  if (scanning) return; scanning = true; renderSync('Scanning Drive…');
  try {
    const folders = []; const queue = [CFG.rootId && { id: CFG.rootId, name: CFG.rootName, path: CFG.rootName }, CFG.importId && CFG.importId !== CFG.rootId && { id: CFG.importId, name: 'Pustak Imports', path: 'Pustak Imports' }].filter(Boolean);
    let n = 0;
    const worker = async () => {
      while (queue.length) {
        const fo = queue.shift();
        const kids = await driveListAll(`'${fo.id}' in parents and trashed=false`, 'id,name,mimeType,size,modifiedTime');
        const files = [];
        for (const k of kids) {
          if (k.mimeType === 'application/vnd.google-apps.folder') queue.push({ id: k.id, name: k.name, path: fo.path + '/' + k.name });
          else files.push({ id: k.id, name: k.name, size: +k.size || 0, mime: k.mimeType, mod: k.modifiedTime });
        }
        folders.push({ ...fo, files }); renderSync(`Scanning… ${++n} folders`);
      }
    };
    // a few workers in parallel; they wait for new folders to appear
    const runners = [];
    for (let i = 0; i < 4; i++) { runners.push(worker()); await sleep(150); }
    await Promise.all(runners);
    while (queue.length) await worker();
    const books = buildBooks(folders, false);
    const locals = LIB.books.filter(b => b.local);
    LIB = { books: books.concat(locals), scanned: Date.now() }; saveLib();
    toast(`Library updated: ${books.length} books`);
    renderAll(); coverQueue();
  } catch (e) { console.error(e); toast(e.message === 'auth' ? 'Please reconnect Google Drive' : 'Scan failed: ' + e.message); }
  scanning = false; renderSync();
}
async function pickLocal() {
  if (window.showDirectoryPicker) {
    try {
      const dir = await showDirectoryPicker({ id: 'pustak' });
      await IDB.set('localDir', dir); await scanLocalHandle(dir); return;
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  $('#localPick').click();
}
async function scanLocalHandle(dir) {
  const entries = [];
  async function walk(h, path) {
    for await (const [name, e] of h.entries()) {
      if (e.kind === 'directory') await walk(e, path + '/' + name);
      else if (AUDIO_EXT.test(name) || BOOK_EXT.test(name) || IMG_EXT.test(name)) entries.push({ path: path + '/' + name, file: await e.getFile() });
    }
  }
  renderSync('Reading folder…'); await walk(dir, dir.name); importLocal(entries);
}
function importLocal(entries) {
  const byDir = {};
  for (const k in LOCAL) if (!k.startsWith('D:')) delete LOCAL[k];
  for (const { path, file } of entries) {
    const dir = path.split('/').slice(0, -1).join('/') || '.';
    const id = 'L:' + path;
    LOCAL[id] = file;
    (byDir[dir] = byDir[dir] || { id: 'L:' + dir + '/', name: dir.split('/').pop(), path: dir, files: [] })
      .files.push({ id, name: file.name, size: file.size, mime: file.type, mod: new Date(file.lastModified).toISOString(), local: true });
  }
  const books = buildBooks(Object.values(byDir), true);
  books.forEach(b => b.files.forEach(f => f.local = true));
  LIB = { books: LIB.books.filter(b => !b.local || b.dev).concat(books), scanned: LIB.scanned }; saveLib();
  toast(`Added ${books.length} books from this device`); renderAll(); renderSync(); coverQueue();
}
$('#localPick').addEventListener('change', e => importLocal([...e.target.files].map(f => ({ path: f.webkitRelativePath || f.name, file: f }))));
$('#localPickFiles').addEventListener('change', e => importLocal([...e.target.files].map(f => ({ path: 'Device/' + f.name, file: f }))));

/* ---------- covers ---------- */
function genCover(b) {
  const m = meta(b); const h = hash(b.id + m.title) % 360;
  return `<div class="gen" style="background:linear-gradient(150deg,hsl(${h} 55% 38%),hsl(${(h + 50) % 360} 60% 22%))"><div class="t">${esc(m.title)}</div><div class="a">${esc(m.author)}</div></div>`;
}
function coverHTML(b) { return COVERS[b.id] ? `<img src="${COVERS[b.id]}" alt="" loading="lazy">` : genCover(b); }
async function shrinkToDataURL(blob, max = 360) {
  const img = await createImageBitmap(blob);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.8);
}
async function setCover(id, dataURL) { COVERS[id] = dataURL; await IDB.set('cover:' + id, dataURL); }
let coverBusy = false;
async function coverQueue(all = false) {
  if (coverBusy) return; coverBusy = true; let changed = 0;
  try {
    for (const b of LIB.books) {
      if (COVERS[b.id]) continue;
      if (b.local && !LOCAL[b.files[0].id] && b.type !== 'link') continue;
      if (!b.local && b.type !== 'link' && !tokenOK() && !navigator.onLine) break;
      try {
        if (b.coverId) {
          const blob = b.local ? LOCAL[b.coverId] : await (await gapi(`files/${b.coverId}?alt=media`)).blob();
          await setCover(b.id, await shrinkToDataURL(blob)); changed++;
        } else if (await realCoverFor(b)) { changed++;
        } else if (b.type === 'pdf' && (b.local || all || (b.size < 60e6))) {
          await setCover(b.id, await pdfCover(b)); changed++;
        } else if (b.type === 'epub' && (b.local || all)) {
          await setCover(b.id, await epubCover(b)); changed++;
        }
      } catch (e) { console.warn('cover', b.title, e); }
      if (changed && changed % 6 === 0) renderAll();
    }
  } finally { coverBusy = false; if (changed) renderAll(); }
}
// real published cover from Open Library / Google Books (skipped for local EPUBs, which carry their own cover, and for covers you chose)
async function realCoverFor(b) {
  if (CFG.realCovers === false || window.PUSTAK_DEMO || !window.realCover || !navigator.onLine || (S.coverMeta || {})[b.id]) return false;
  if (b.type === 'epub' && b.local) return false;
  const m = meta(b); if (!m.title || m.title.length < 3) return false;
  const u = await realCover(m.title, m.author, true); if (!u) return false;
  try { const r = await fetch(u); if (!r.ok) return false; const blob = await r.blob(); if (blob.size < 1500) return false; await setCover(b.id, await shrinkToDataURL(blob)); return true; } catch { return false; }
}
async function pdfCover(b) {
  const src = b.local ? { data: await LOCAL[b.files[0].id].arrayBuffer() } : swReady() ? { url: './stream/' + b.files[0].id, disableAutoFetch: true, disableStream: true } : { data: await fileBuffer(b.files[0]) };
  postToken();
  const pdf = await pdfjsLib.getDocument(src).promise; const page = await pdf.getPage(1);
  const vp = page.getViewport({ scale: 1 }); const s = 360 / Math.max(vp.width, vp.height); const v2 = page.getViewport({ scale: s });
  const c = document.createElement('canvas'); c.width = v2.width; c.height = v2.height;
  await page.render({ canvasContext: c.getContext('2d'), viewport: v2 }).promise; pdf.destroy();
  return c.toDataURL('image/jpeg', 0.8);
}
async function epubCover(b, bookObj) {
  const bk = bookObj || ePub(await fileBuffer(b.files[0]));
  await bk.ready; const url = await bk.coverUrl(); if (!url) throw new Error('no cover');
  const blob = await (await fetch(url)).blob(); if (!bookObj) bk.destroy();
  return shrinkToDataURL(blob);
}

/* ---------- sync with Drive appData ---------- */
let syncing = false, stateFileId = load('pustak.sfid', null);
function mergeState(R) {
  if (!R || !R.v) return;
  const del = Object.assign({}, R.deleted || {}, S.deleted); S.deleted = del;
  for (const id in R.progress || {}) if (!S.progress[id] || (R.progress[id].updated || 0) > (S.progress[id].updated || 0)) S.progress[id] = R.progress[id];
  for (const id in R.meta || {}) if (!S.meta[id] || (R.meta[id].at || 0) > (S.meta[id].at || 0)) S.meta[id] = R.meta[id];
  for (const id in R.bookmarks || {}) {
    const mine = S.bookmarks[id] || []; const ids = new Set(mine.map(x => x.id));
    S.bookmarks[id] = mine.concat(R.bookmarks[id].filter(x => !ids.has(x.id))).filter(x => !del[x.id]);
  }
  for (const id in S.bookmarks) S.bookmarks[id] = S.bookmarks[id].filter(x => !del[x.id]);
  const hl = new Map(S.highlights.map(h => [h.id, h]));
  for (const h of R.highlights || []) if (!hl.has(h.id) || (h.at || 0) > (hl.get(h.id).at || 0)) hl.set(h.id, h);
  S.highlights = [...hl.values()].filter(h => !del[h.id]).sort((a, b) => b.created - a.created);
  const wm = new Map((S.words || []).map(w => [w.id, w]));
  for (const w of R.words || []) if (!wm.has(w.id) || (w.at || 0) > (wm.get(w.id).at || 0)) wm.set(w.id, w);
  const seen = new Set(); S.words = [...wm.values()].filter(w => !del[w.id]).sort((a, b) => b.created - a.created).filter(w => !seen.has(w.base) && seen.add(w.base));
  for (const d in R.stats || {}) {
    S.stats[d] = S.stats[d] || {};
    for (const dev in R.stats[d]) { const a = S.stats[d][dev] || { read: 0, listen: 0 }, b = R.stats[d][dev]; S.stats[d][dev] = { read: Math.max(a.read || 0, b.read || 0), listen: Math.max(a.listen || 0, b.listen || 0) }; }
  }
  Object.assign(S.durs, R.durs || {});
  for (const id in R.bt || {}) S.bt[id] = Math.max(S.bt[id] || 0, R.bt[id]);
  S.act = S.act || {}; for (const d in R.act || {}) { const a = S.act[d] = S.act[d] || {}; for (const k in R.act[d]) a[k] = Math.max(a[k] || 0, R.act[d][k]); }
  { S.chal = S.chal || {}; const rc = R.chal || {}; for (const k of ['done', 'pick', 'swap']) S.chal[k] = Object.assign({}, rc[k] || {}, S.chal[k] || {}); S.chal.ev = S.chal.ev || {}; for (const t in rc.ev || {}) S.chal.ev[t] = [...new Set([...(S.chal.ev[t] || []), ...rc.ev[t]])].sort().slice(-400); }
  Object.assign(S.ratings, R.ratings || {}); Object.assign(S.notFor, R.notFor || {});
  { const seen = new Set(S.want.map(w => normT(w.title))); for (const w of R.want || []) if (!seen.has(normT(w.title))) S.want.push(w); }
  for (const dev in R.hours || {}) { const a = S.hours[dev] || [], b = R.hours[dev]; S.hours[dev] = b.map((v, i) => Math.max(v || 0, a[i] || 0)); }
  S.links = S.links || {};
  for (const id in R.links || {}) if (!S.links[id] || (R.links[id].at || 0) > (S.links[id].at || 0)) S.links[id] = R.links[id];
  S.coverMeta = S.coverMeta || {};
  for (const id in R.coverMeta || {}) { const a = S.coverMeta[id], b = R.coverMeta[id]; if (!a || (b.at || 0) > (a.at || 0)) S.coverMeta[id] = b; else if (a.at === b.at) S.coverMeta[id] = Object.assign({}, b, a, { fid: a.fid || b.fid, up: Math.max(a.up || 0, b.up || 0) }); }
  S.ai = Object.assign({}, R.ai || {}, S.ai);
  const aiKeys = Object.keys(S.ai); if (aiKeys.length > 80) aiKeys.sort((a, b) => (S.ai[a].t || 0) - (S.ai[b].t || 0)).slice(0, aiKeys.length - 80).forEach(k => delete S.ai[k]);
  if ((R.settingsAt || 0) > (S.settingsAt || 0)) { S.settings = Object.assign(S.settings, R.settings); S.settingsAt = R.settingsAt; }
}
async function syncNow(manual) {
  if (syncing || !CFG.signedIn) return; if (!tokenOK()) { if (manual) await signIn('').catch(() => { }); if (!tokenOK()) return; }
  syncing = true; renderSync('Syncing…');
  try {
    if (!stateFileId) {
      const r = await (await gapi(`files?spaces=appDataFolder&q=${encodeURIComponent("name='pustak-state.json'")}&fields=files(id)`)).json();
      stateFileId = r.files && r.files[0] ? r.files[0].id : null; store('pustak.sfid', stateFileId);
    }
    if (stateFileId) {
      try { mergeState(await (await gapi(`files/${stateFileId}?alt=media`)).json()); }
      catch (e) { if (String(e.message).includes('404')) { stateFileId = null; store('pustak.sfid', null); } else throw e; }
    }
    S.updated = Date.now(); store('pustak.state', S);
    const body = JSON.stringify(S);
    if (stateFileId) {
      await gapi(`https://www.googleapis.com/upload/drive/v3/files/${stateFileId}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
    } else {
      const bd = 'pustak' + uid();
      const mp = `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: 'pustak-state.json', parents: ['appDataFolder'] })}\r\n--${bd}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${bd}--`;
      const r = await (await gapi('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + bd }, body: mp })).json();
      stateFileId = r.id; store('pustak.sfid', stateFileId);
    }
    CFG.lastSync = Date.now(); saveCfg();
    if (window.syncCovers) syncCovers().catch(e => console.warn('covers', e));
    if (manual) toast('Synced ✓');
    if (!R.b) renderAll();
  } catch (e) { console.warn('sync', e); if (manual) toast('Sync failed: ' + e.message); }
  syncing = false; renderSync();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { P.saveProgress(); saveState(false); syncNow(); } else if (CFG.signedIn && Date.now() - CFG.lastSync > 60000) syncNow(); });
setInterval(() => { if (!document.hidden) syncNow(); }, 180000);
function renderSync(msg) {
  const el = $('#syncDot');
  if (msg) { el.innerHTML = `<span class="spin" style="width:12px;height:12px;border-width:2px"></span> ${esc(msg)}`; return; }
  el.textContent = !CFG.signedIn ? (LIB.books.length ? 'This device only' : '') : CFG.lastSync ? '☁ synced ' + ago(CFG.lastSync) : '☁ not synced yet';
}

/* ---------- navigation & views ---------- */
let VIEW = 'home';
function go(v) {
  VIEW = v; $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  renderView(v); $('main').scrollTop = 0;
}
$$('#tabs button').forEach(b => b.onclick = () => go(b.dataset.v));
$('#btnRescan').onclick = () => {
  if (CFG.signedIn && CFG.rootId) scanDrive();
  else if (LIB.books.some(b => b.local)) pickLocal(); else go('settings');
};
function renderAll() { renderView(VIEW); renderMini(); }
function renderView(v) {
  ({ home: renderHome, library: renderLibrary, highlights: window.renderHighlights, stats: renderStats, settings: renderSettings }[v] || (() => { }))();
}
function pctOf(b) { const p = prog(b.id); return p ? Math.round((p.finished ? 1 : p.pct || 0) * 100) : 0; }
function bookTile(b) {
  const m = meta(b), p = pctOf(b), pr = prog(b.id);
  const badge = b.type === 'link' ? LINK_SRC[b.src].badge : b.type === 'audio' ? '🎧' : b.type === 'pdf' ? 'PDF' : 'EPUB';
  return `<div class="book ${b.type === 'audio' || b.audio ? 'audio' : ''}" data-id="${esc(b.id)}">
    <div class="cover">${coverHTML(b)}<span class="badge">${badge}${pr && pr.finished ? ' ✓' : ''}</span>${OFF.has(b.files[0].id) || b.local ? '<span class="badge off">' + (b.local ? 'device' : '⬇') + '</span>' : ''}${p && !(pr && pr.finished) ? `<div class="pbar"><i style="width:${p}%"></i></div>` : ''}</div>
    <div class="bt">${esc(m.title)}</div><div class="ba">${esc(m.author || (b.type === 'audio' ? fmtDur(totalDur(b)) : ''))}</div></div>`;
}
function bindTiles(root) {
  $$('.book', root).forEach(el => {
    let t; const id = el.dataset.id;
    el.onclick = () => { if (el._lp) { el._lp = false; return; } openBook(bookById(id)); };
    el.oncontextmenu = e => { e.preventDefault(); bookSheet(bookById(id)); };
    el.addEventListener('touchstart', () => { t = setTimeout(() => { el._lp = true; bookSheet(bookById(id)); }, 550); }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach(ev => el.addEventListener(ev, () => clearTimeout(t), { passive: true }));
  });
}
function totalDur(b) { const d = S.durs[b.id]; return d ? d.reduce((a, x) => a + (x || 0), 0) : 0; }
function recent() {
  return LIB.books.filter(b => prog(b.id) && !prog(b.id).finished && (prog(b.id).pct || 0) > 0)
    .sort((a, b) => prog(b.id).updated - prog(a.id).updated);
}
function renderHome() {
  const el = $('#v-home');
  if (!LIB.books.length) {
    el.innerHTML = `<div class="empty"><b>📚🎧</b><h2>Welcome to Pustak</h2>
      <p>Your audiobooks and ebooks in one place, with your place saved across phone and laptop.</p></div>
      <div class="card"><h3 style="margin-top:0">1. Connect Google Drive</h3><p class="muted small">Stream books from your Drive "Books" folder on any device. Needs a free Google Client ID (one-time setup, see SETUP guide).</p>
      <button class="btn pri" onclick="go('settings')">Set up Google Drive</button></div><br>
      <div class="card"><h3 style="margin-top:0">or add books from this device</h3><p class="muted small">Saved inside the app on this phone or laptop, and they work offline.</p>
      <button class="btn pri" onclick="addBooksSheet()">＋ Add books</button> <button class="btn" onclick="pickLocal()">Just open a folder</button></div>`;
    return;
  }
  const rc = recent(); const top = rc[0];
  const t = dayTotals(dayKey()); const mins = Math.round((t.read + t.listen) / 60); const goal = S.settings.goal;
  let h = '';
  if (CFG.clientId && !tokenOK() && LIB.books.some(b => !b.local)) h += `<div class="card row" style="margin:6px 0 14px"><div class="grow small">Google Drive needs a quick reconnect to stream books.</div><button class="btn sm pri" id="hConn">Connect</button></div>`;
  if (top) {
    const m = meta(top), p = prog(top.id);
    const sub = top.type === 'audio' ? `${chapName(top, p.track || 0)} · ${fmtDur(remainingAudio(top))} left` : `${p.chapter ? esc(p.chapter) + ' · ' : ''}${pctOf(top)}% read`;
    h += `<h2>Continue ${top.type === 'audio' ? 'listening' : 'reading'}</h2>
    <div class="cont" data-id="${esc(top.id)}"><div class="cover ${top.type === 'audio' ? '' : ''}" style="${top.type === 'audio' ? 'aspect-ratio:1' : ''}">${coverHTML(top)}</div>
      <div class="meta"><div class="t">${esc(m.title)}</div><div class="small muted">${esc(m.author)}</div>
      <div class="line"><i style="width:${pctOf(top)}%"></i></div><div class="small muted">${sub}</div></div>
      <div class="go">${top.type === 'audio' ? '▶' : '📖'}</div></div>`;
  }
  h += `<div class="row" style="margin-top:16px"><div class="card grow"><div class="small muted">Today</div><b style="font-size:20px">${mins} / ${goal} min</b>
      <div class="line" style="height:5px;background:var(--bg3);border-radius:3px;margin-top:8px;overflow:hidden"><i style="display:block;height:100%;width:${Math.min(100, mins / goal * 100)}%;background:var(--ok)"></i></div></div>
      <div class="card" style="text-align:center;min-width:96px"><div class="small muted">Streak</div><b style="font-size:20px">🔥 ${streak()}</b></div></div>`;
  if (rc.length > 1) h += `<h2>In progress</h2><div class="shelf">${rc.slice(1, 15).map(bookTile).join('')}</div>`;
  const aud = LIB.books.filter(b => b.type === 'audio'), eb = LIB.books.filter(b => b.type === 'epub' || b.type === 'pdf'), lk = LIB.books.filter(b => b.type === 'link');
  const byMod = arr => arr.slice().sort((a, b) => String(b.mod || '').localeCompare(String(a.mod || '')));
  if (aud.length) h += `<h2>Audiobooks <span class="small muted">(${aud.length})</span></h2><div class="shelf">${byMod(aud).slice(0, 20).map(bookTile).join('')}</div>`;
  if (eb.length) h += `<h2>Ebooks <span class="small muted">(${eb.length})</span></h2><div class="shelf">${byMod(eb).slice(0, 20).map(bookTile).join('')}</div>`;
  if (lk.length) h += `<h2>In other apps <span class="small muted">(${lk.length})</span></h2><div class="shelf">${byMod(lk).slice(0, 20).map(bookTile).join('')}</div>`;
  const hl = S.highlights[Math.floor(Date.now() / 86400000) % Math.max(1, S.highlights.length)];
  if (hl) h += `<h2>Quote of the day</h2><div class="hl"><q>${esc(hl.text)}</q><div class="src">— ${esc(hl.author || '')}${hl.author ? ', ' : ''}<i>${esc(hl.title)}</i></div><div class="acts"><button class="btn sm" onclick="openCardMaker(S.highlights.find(x=>x.id==='${hl.id}'))">📸 Make post</button></div></div>`;
  el.innerHTML = h; bindTiles(el);
  const c = $('.cont', el); if (c) c.onclick = () => openBook(bookById(c.dataset.id));
  const hc = $('#hConn', el); if (hc) hc.onclick = () => signIn('').then(() => { renderAll(); syncNow(); coverQueue(); }).catch(e => toast(e.message || 'Sign-in cancelled'));
}
function streak() {
  let n = 0; const d = new Date();
  const ok = k => { const t = dayTotals(k); return t.read + t.listen >= 300; };
  if (!ok(dayKey(d))) d.setDate(d.getDate() - 1);
  while (ok(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
let LF = { type: 'all', status: 'all', sort: 'recent', q: '' };
function renderLibrary() {
  const el = $('#v-library');
  const chip = (k, v, label) => `<button class="chip ${LF[k] === v ? 'on' : ''}" data-k="${k}" data-v="${v}">${label}</button>`;
  el.innerHTML = `<div class="row" style="margin:6px 0 10px"><input id="lq" placeholder="Search title or author…" value="${esc(LF.q)}" class="grow"><button class="btn pri" id="lAdd">＋ Add</button></div>
    <div class="chips">${chip('type', 'all', 'All')}${chip('type', 'audio', '🎧 Audiobooks')}${chip('type', 'epub', 'EPUB')}${chip('type', 'pdf', 'PDF')}${LIB.books.some(b => b.type === 'link') ? chip('type', 'link', '🔗 Other apps') : ''}</div>
    <div class="row" style="margin-bottom:12px"><div class="chips grow" style="padding:0">${chip('status', 'all', 'Any')}${chip('status', 'new', 'Not started')}${chip('status', 'reading', 'In progress')}${chip('status', 'done', 'Finished')}</div>
    <select id="lsort" style="width:auto;padding:7px 10px"><option value="recent">Recent</option><option value="added">Newest</option><option value="title">Title</option><option value="author">Author</option><option value="progress">Progress</option></select></div>
    <div class="grid" id="lgrid"></div>`;
  $('#lsort').value = LF.sort; $('#lAdd').onclick = addBooksSheet;
  $$('.chip', el).forEach(c => c.onclick = () => { LF[c.dataset.k] = c.dataset.v; renderLibrary(); });
  $('#lsort').onchange = e => { LF.sort = e.target.value; drawGrid(); };
  $('#lq').oninput = e => { LF.q = e.target.value; drawGrid(); };
  drawGrid();
}
function drawGrid() {
  const q = LF.q.toLowerCase();
  let arr = LIB.books.filter(b => {
    if (LF.type !== 'all' && b.type !== LF.type) return false;
    const p = prog(b.id);
    if (LF.status === 'new' && p && (p.pct > 0 || p.finished)) return false;
    if (LF.status === 'reading' && !(p && p.pct > 0 && !p.finished)) return false;
    if (LF.status === 'done' && !(p && p.finished)) return false;
    if (q) { const m = meta(b); if (!(m.title + ' ' + m.author + ' ' + (b.path || '')).toLowerCase().includes(q)) return false; }
    return true;
  });
  const T = b => meta(b).title.toLowerCase(), A = b => (meta(b).author || '').toLowerCase();
  const sorts = {
    recent: (a, b) => ((prog(b.id) || {}).updated || 0) - ((prog(a.id) || {}).updated || 0) || T(a).localeCompare(T(b)),
    added: (a, b) => String(b.mod || '').localeCompare(String(a.mod || '')),
    title: (a, b) => T(a).localeCompare(T(b)), author: (a, b) => A(a).localeCompare(A(b)) || T(a).localeCompare(T(b)),
    progress: (a, b) => pctOf(b) - pctOf(a)
  };
  arr.sort(sorts[LF.sort]);
  const g = $('#lgrid');
  g.innerHTML = arr.length ? arr.map(bookTile).join('') : `<div class="empty" style="grid-column:1/-1"><b>🔍</b>No books here.</div>`;
  bindTiles(g);
}
function bookSheet(b) {
  if (!b) return; const m = meta(b), p = prog(b.id) || {};
  const size = b.size ? (b.size / 1048576).toFixed(b.size > 1e8 ? 0 : 1) + ' MB' : '';
  sheet(`<div class="row" style="align-items:flex-start"><div class="cover" style="width:96px;flex:none;${b.type === 'audio' ? 'aspect-ratio:1' : ''}">${coverHTML(b)}</div>
    <div class="grow"><h3 style="margin:0">${esc(m.title)}</h3><div class="muted small">${esc(m.author)}</div>
    <div class="small muted" style="margin-top:6px">${b.type === 'link' ? LINK_SRC[b.src].name : b.type.toUpperCase()}${size ? ' · ' + size : ''}${b.type === 'audio' ? ' · ' + b.files.length + ' file(s)' + (totalDur(b) ? ' · ' + fmtDur(totalDur(b)) : '') : ''}<br>${pctOf(b)}% ${p.finished ? '· finished' : ''}${S.bt[b.id] > 60 ? ' · ' + fmtDur(S.bt[b.id]) + ' spent' : ''}${p.updated ? ' · ' + ago(p.updated) : ''}</div></div></div>
    <div class="list" style="margin-top:10px">
      <button id="bOpen">${b.type === 'audio' ? '▶ Play' : '📖 Read'}</button>
      <button id="bFin">${p.finished ? '↺ Mark as not finished' : '✓ Mark as finished'}</button>
      ${b.dev ? '<button id="bDel">🗑 Remove from this device</button>' : ''}
      ${b.local ? '' : `<button id="bOff">${OFF.has(b.files[0].id) ? '🗑 Remove offline copy' : '⬇ Save for offline'}</button>`}
      <button id="bAI">✨ AI: what is this book about?</button>
      <button id="bReset">⟲ Start from the beginning</button>
    </div>
    <label class="f">Title</label><input id="bT" value="${esc(m.title)}"><label class="f">Author</label><input id="bA" value="${esc(m.author)}">
    <div class="row" style="margin-top:12px"><button class="btn pri" id="bSave">Save details</button><button class="btn" id="bCov">🎨 Cover Studio</button></div>
    <p class="small muted">${esc(b.path || '')}</p>`, s => {
    $('#bOpen', s).onclick = () => { closeSheet(); openBook(b); };
    $('#bFin', s).onclick = () => { S.progress[b.id] = Object.assign({}, p, { finished: !p.finished, pct: p.finished ? p.pct || 0 : 1, updated: Date.now(), finishedAt: p.finished ? 0 : Date.now() }); saveState(); closeSheet(); renderAll(); };
    const off = $('#bOff', s); if (off) off.onclick = () => { closeSheet(); toggleOffline(b); };
    const del = $('#bDel', s); if (del) del.onclick = () => { closeSheet(); removeFromDevice(b); };
    $('#bAI', s).onclick = () => { closeSheet(); aiBookAbout(b); };
    $('#bReset', s).onclick = () => { delete S.progress[b.id]; saveState(); closeSheet(); renderAll(); toast('Progress reset'); };
    $('#bSave', s).onclick = () => { S.meta[b.id] = { title: $('#bT').value.trim() || b.title, author: $('#bA').value.trim(), at: Date.now() }; saveState(); closeSheet(); renderAll(); };
    $('#bCov', s).onclick = () => coverStudio(b);
  });
}
async function toggleOffline(b) {
  const c = await caches.open('pustak-books');
  if (OFF.has(b.files[0].id)) {
    for (const f of b.files) { await c.delete('./stream/' + f.id); OFF.delete(f.id); }
    saveOff(); renderAll(); toast('Offline copy removed'); return;
  }
  if (!swReady()) return toast('Offline saving needs the app to be reloaded once');
  if (!tokenOK()) await signIn('');
  postToken();
  let i = 0;
  for (const f of b.files) {
    i++; toast(`Saving for offline… ${i}/${b.files.length}`, { ms: 600000 });
    try {
      const r = await fetch('./stream/' + f.id); if (!r.ok) throw new Error(r.status);
      await c.put('./stream/' + f.id, r); OFF.add(f.id); saveOff();
    } catch (e) { toast('Download failed: ' + e.message); return; }
  }
  toast('Saved for offline ✓'); renderAll();
}
async function openBook(b) {
  if (!b) return;
  if (b.dev && !LOCAL[b.files[0].id]) await hydrateDevice();
  if (b.local && !b.dev && !LOCAL[b.files[0].id] && window.PUSTAK_DEMO) { await loadDemo(); b = bookById(b.id) || b; }
  if (b.local && !LOCAL[b.files[0].id]) {
    if (b.dev) return toast('This book is missing from this device\'s storage');
    const dir = await IDB.get('localDir');
    if (dir && dir.requestPermission && (await dir.requestPermission({ mode: 'read' })) === 'granted') await scanLocalHandle(dir);
    else { toast('Re-open the folder to read device books', { action: 'Open', fn: pickLocal }); return; }
    b = LIB.books.find(x => x.files[0].name === b.files[0].name && x.local) || b;
  }
  const p = prog(b.id);
  const gapDays = p && p.updated ? (Date.now() - p.updated) / 86400000 : 0;
  if (b.type === 'audio') { await P.load(b, { autoplay: true }); P.open(); }
  else await openReader(b);
  if (gapDays > 2 && (p.pct || 0) > 0.02 && !p.finished) setTimeout(() => toast(`Welcome back! It's been ${Math.round(gapDays)} days.`, { action: '✨ Recap', fn: () => aiRecap(b) }), 1200);
}

/* ---------- stats view ---------- */
function renderStats() {
  const el = $('#v-stats'); const days = [];
  for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
  const vals = days.map(d => dayTotals(dayKey(d)));
  const max = Math.max(1, ...vals.map(v => v.read + v.listen));
  let tr = 0, tl = 0; for (const d in S.stats) { const t = dayTotals(d); tr += t.read; tl += t.listen; }
  let wk = 0; vals.slice(-7).forEach(v => wk += v.read + v.listen);
  const fin = LIB.books.filter(b => (prog(b.id) || {}).finished);
  const t = vals[vals.length - 1];
  el.innerHTML = `<h2>Your stats</h2><div class="stat">
    <div class="card"><b>${Math.round((t.read + t.listen) / 60)}m</b><span class="small muted">today (goal ${S.settings.goal}m)</span></div>
    <div class="card"><b>🔥 ${streak()}</b><span class="small muted">day streak (5+ min/day)</span></div>
    <div class="card"><b>${fmtDur(wk)}</b><span class="small muted">this week</span></div>
    <div class="card"><b>${fin.length}</b><span class="small muted">books finished</span></div>
    <div class="card"><b>${fmtDur(tl)}</b><span class="small muted">listened all time</span></div>
    <div class="card"><b>${fmtDur(tr)}</b><span class="small muted">read all time</span></div></div>
    <h3>Last 14 days</h3><div class="card"><div class="bars">${vals.map((v, i) => `<div><i class="l" style="height:${v.listen / max * 100}%"></i><i style="height:${v.read / max * 100}%;margin-top:-3px"></i>${days[i].getDate()}</div>`).join('')}</div>
    <div class="legend"><span>Reading</span><span class="l">Listening</span></div></div>
    <h3>Daily goal</h3><div class="opt">${[15, 20, 30, 45, 60, 90].map(g => `<button class="chip ${S.settings.goal === g ? 'on' : ''}" data-g="${g}">${g} min</button>`).join('')}</div>
    ${fin.length ? `<h3>Finished</h3><div class="shelf">${fin.map(bookTile).join('')}</div>` : ''}`;
  $$('[data-g]', el).forEach(b => b.onclick = () => { setSetting('goal', +b.dataset.g); renderStats(); });
  bindTiles(el);
}

const APP_VERSION = 19;
/* ---------- settings view ---------- */
function renderSettings() {
  const el = $('#v-settings');
  const origin = location.origin + location.pathname.replace(/[^/]*$/, '');
  el.innerHTML = `<div class="small muted" style="text-align:right;margin-top:6px">Pustak version ${APP_VERSION}</div><h2>Google Drive</h2><div class="card">
    <label class="f" style="margin-top:0">Google OAuth Client ID</label>
    <input id="sCid" placeholder="xxxxxxxx.apps.googleusercontent.com" value="${esc(CFG.clientId)}">
    <p class="small muted">One-time setup, see the SETUP guide. Add <b>${esc(location.origin)}</b> as an "Authorised JavaScript origin".</p>
    <div class="row"><button class="btn pri" id="sConn">${tokenOK() ? '✓ Connected' : 'Connect Drive'}</button>${CFG.signedIn ? '<button class="btn" id="sOut">Disconnect</button>' : ''}</div>
    <label class="f">Books folder</label>
    <div class="row"><div class="grow">${CFG.rootName ? '📁 ' + esc(CFG.rootName) : '<span class="muted">Not chosen</span>'}</div><button class="btn sm" id="sRoot">Choose</button><button class="btn sm" id="sScan">Rescan</button></div>
    <p class="small muted">Folder layout: one folder per audiobook (its mp3 files are the chapters), or single .m4b files. EPUB and PDF files anywhere inside. A cover.jpg in an audiobook folder becomes its cover.</p>
    <div class="row"><button class="btn sm" id="sSync">Sync now</button><span class="small muted">${CFG.lastSync ? 'Last sync ' + ago(CFG.lastSync) : ''}</span></div>
    <button class="btn sm" id="sCovers" style="margin-top:10px">Fetch all ebook covers (uses data)</button>
  </div>
  <h2>Import</h2><div class="card"><p class="small muted" style="margin-top:0">Add books to your library: uploaded to Google Drive (all devices) or kept on this device. Also import your Kindle highlights.</p>
    <div class="row" style="flex-wrap:wrap"><button class="btn pri" id="sImpB">＋ Add books</button><button class="btn" id="sImpK">❝ Kindle highlights</button></div>
    <p class="small muted">Read a folder without copying it: <button class="btn sm" id="sLocal">Open folder</button></p></div>
  <h2>Covers</h2><div class="card"><p class="small muted" style="margin-top:0">Long-press any book → 🎨 Cover Studio to design a new cover, find the real one online, or create AI artwork. Or fix every book without a cover at once:</p>
    <div class="row" style="flex-wrap:wrap"><button class="btn" id="sCovOn">🔎 Find missing covers online</button><button class="btn" id="sCovDe">🎨 Design missing covers</button></div>
    <label class="row small" style="margin-top:10px"><input type="checkbox" id="sReal" style="width:auto" ${CFG.realCovers === false ? '' : 'checked'}> Use real published covers from the internet (Open Library, Google Books) when a book has no cover</label></div>
  <h2>Player</h2><div class="card">
    <label class="f" style="margin-top:0">Skip back</label><div class="opt">${[10, 15, 30, 45, 60].map(s => `<button class="chip ${CFG.skipB === s ? 'on' : ''}" data-sb="${s}">${s}s</button>`).join('')}</div>
    <label class="f">Skip forward</label><div class="opt">${[10, 15, 30, 45, 60].map(s => `<button class="chip ${CFG.skipF === s ? 'on' : ''}" data-sf="${s}">${s}s</button>`).join('')}</div></div>
  <h2>AI</h2><div class="card">
    <label class="f" style="margin-top:0">Provider</label>
    <select id="sAip"><option value="gemini">Google Gemini (free tier available, live Google Search)</option><option value="groq">Groq (free, fast, no card needed)</option><option value="openai">Other OpenAI-compatible (OpenRouter, OpenAI…)</option></select>
    <label class="f">API key <span class="muted">(stays on this device)</span></label><input id="sAik" type="password" value="${esc(CFG.aiKey)}" placeholder="Paste key">
    <label class="f">Model <span class="muted">(Gemini: leave as gemini-2.5-flash, or pick one)</span></label><input id="sAim" list="sAimL" value="${esc(CFG.aiModel)}" placeholder="gemini-2.5-flash"><datalist id="sAimL"></datalist>
    <div id="sBaseW"><label class="f">Base URL</label><input id="sAib" value="${esc(CFG.aiBase)}" placeholder="https://api.groq.com/openai/v1"></div>
    <div id="sBackW"><label class="f">Backup: free Groq key <span class="muted">(optional; used automatically when Gemini runs out of credits or hits its limit. Get one free at console.groq.com/keys)</span></label><input id="sGrk" type="password" value="${esc(CFG.groqKey || '')}" placeholder="gsk_…"></div>
    <div class="row" style="margin-top:12px"><button class="btn pri" id="sAiSave">Save</button><button class="btn" id="sAiTest">Test</button></div>
    <label class="f">New York Times Books API key <span class="muted">(optional, free at developer.nytimes.com; shows NYT bestseller lists in Discover)</span></label><input id="sNyt" type="password" value="${esc(CFG.nytKey || '')}" placeholder="Paste key">
    <p class="small muted">Get a free Gemini key at aistudio.google.com → "Get API key". Model names change over time; if one stops working, pick a current one from the provider's list.</p></div>
  <h2>Social posts</h2><div class="card"><label class="f" style="margin-top:0">Your handle (shown on quote cards)</label><input id="sHandle" value="${esc(CFG.handle)}" placeholder="@yourpage"></div>
  <h2>Backup</h2><div class="card"><div class="row" style="flex-wrap:wrap"><button class="btn" id="sExp">Export progress & notes</button><button class="btn" id="sImp">Import backup</button><button class="btn" id="sClr">Clear offline books</button></div>
  <p class="small muted">Progress, highlights, bookmarks and stats sync automatically through a hidden file in your Drive (app data).</p></div>
  <p class="small muted" style="text-align:center;margin-top:24px">Pustak v1 · ${LIB.books.length} books · app address: ${esc(origin)}</p>`;
  const MODELS = { gemini: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'], groq: ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'], openai: [] };
  const aiUI = (v, fresh) => {
    $('#sBaseW').classList.toggle('hide', v !== 'openai'); $('#sBackW').classList.toggle('hide', v !== 'gemini');
    $('#sAimL').innerHTML = MODELS[v].map(m => `<option value="${m}">`).join(''); $('#sAim').placeholder = MODELS[v][0] || 'model name';
    if (fresh) { $('#sAim').value = MODELS[v][0] || ''; if (v === 'groq' && !$('#sAik').value && CFG.groqKey) $('#sAik').value = CFG.groqKey; }
    if (v === 'groq') { const k = $('#sAik').value.trim() || CFG.groqKey; if (k && k.startsWith('gsk')) groqModels(k, true).then(ids => { if (!ids.length) return; $('#sAimL').innerHTML = ids.map(m => `<option value="${m}">`).join(''); if (fresh || !ids.includes($('#sAim').value)) $('#sAim').value = ids[0]; }); }
  };
  $('#sAip').value = CFG.aiProvider; aiUI(CFG.aiProvider);
  $('#sAip').onchange = e => aiUI(e.target.value, true);
  $('#sConn').onclick = async () => {
    const cid = $('#sCid').value.trim(); if (!cid) return toast('Paste your Client ID first');
    if (cid !== CFG.clientId) { CFG.clientId = cid; saveCfg(); tokenClient = null; }
    try { await signIn('consent'); toast('Google Drive connected ✓'); await syncNow(); if (!CFG.rootId) chooseRoot(); renderSettings(); }
    catch (e) { toast('Sign-in failed: ' + (e.message || e.type || e.error || 'cancelled')); }
  };
  const out = $('#sOut'); if (out) out.onclick = () => { if (TOK.token && window.google) google.accounts.oauth2.revoke(TOK.token, () => { }); TOK = { token: null, exp: 0 }; store('pustak.tok', TOK); CFG.signedIn = false; saveCfg(); renderSettings(); renderSync(); };
  $('#sRoot').onclick = chooseRoot; $('#sScan').onclick = scanDrive; $('#sSync').onclick = () => syncNow(true);
  $('#sReal').onchange = e => { CFG.realCovers = e.target.checked; saveCfg(); if (e.target.checked) coverQueue(); };
  $('#sCovOn').onclick = () => bulkCovers('online'); $('#sCovDe').onclick = () => bulkCovers('design');
  $('#sCovers').onclick = () => { toast('Fetching covers in the background…'); coverQueue(true); };
  $('#sLocal').onclick = pickLocal; $('#sImpB').onclick = addBooksSheet; $('#sImpK').onclick = pickClippings;
  $$('[data-sb]', el).forEach(b => b.onclick = () => { CFG.skipB = +b.dataset.sb; saveCfg(); renderSettings(); P.updSkip(); });
  $$('[data-sf]', el).forEach(b => b.onclick = () => { CFG.skipF = +b.dataset.sf; saveCfg(); renderSettings(); P.updSkip(); });
  $('#sAiSave').onclick = () => { CFG.aiProvider = $('#sAip').value; CFG.aiKey = $('#sAik').value.trim(); CFG.aiModel = $('#sAip').value === 'gemini' ? geminiModel($('#sAim').value) : $('#sAim').value.trim(); $('#sAim').value = CFG.aiModel; delete CFG.aiModelOk; CFG.aiBase = $('#sAip').value === 'groq' ? GROQ_BASE : $('#sAib').value.trim().replace(/\/$/, ''); CFG.groqKey = $('#sGrk').value.trim(); if (CFG.aiProvider === 'groq' && !CFG.aiModel) CFG.aiModel = GROQ_MODEL; CFG.groqList = null; CFG.nytKey = $('#sNyt').value.trim(); saveCfg(); toast('AI settings saved'); };
  $('#sAiTest').onclick = async () => { $('#sAiSave').click(); try { const r = await aiCall('Reply with exactly: Pustak AI is working ✓', { max: 30 }); toast(r.trim().slice(0, 80)); } catch (e) { toast('AI error: ' + e.message, { ms: 6000 }); } };
  $('#sHandle').onchange = e => { CFG.handle = e.target.value.trim(); saveCfg(); };
  $('#sExp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' })); a.download = `pustak-backup-${dayKey()}.json`; a.click(); };
  $('#sImp').onclick = () => $('#importPick').click();
  $('#sClr').onclick = async () => { await caches.delete('pustak-books'); OFF = new Set(); saveOff(); toast('Offline books cleared'); renderAll(); };
}
$('#importPick').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { mergeState(JSON.parse(await f.text())); saveState(); toast('Backup imported'); renderAll(); } catch { toast('Not a valid backup file'); } });
async function chooseRoot() {
  if (!tokenOK()) { try { await signIn(''); } catch { return toast('Connect Google Drive first'); } }
  const trail = [{ id: 'root', name: 'My Drive' }];
  const draw = async () => {
    const cur = trail[trail.length - 1];
    sheet(`<h3>Choose your Books folder</h3><div class="small muted">${trail.map(t => esc(t.name)).join(' › ')}</div><div class="list" id="fl"><div class="li"><span class="spin"></span></div></div>
      <div class="row" style="margin-top:12px">${trail.length > 1 ? '<button class="btn" id="fUp">← Back</button>' : ''}<div class="grow"></div>${cur.id !== 'root' ? '<button class="btn pri" id="fUse">Use this folder</button>' : ''}</div>`);
    if ($('#fUp')) $('#fUp').onclick = () => { trail.pop(); draw(); };
    if ($('#fUse')) $('#fUse').onclick = () => { CFG.rootId = cur.id; CFG.rootName = cur.name; saveCfg(); closeSheet(); scanDrive(); renderSettings(); };
    try {
      const list = await driveListAll(`'${cur.id}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`, 'id,name');
      list.sort((a, b) => a.name.localeCompare(b.name));
      $('#fl').innerHTML = list.length ? list.map(f => `<button data-id="${f.id}" data-n="${esc(f.name)}">📁 ${esc(f.name)}</button>`).join('') : '<div class="li muted">No sub-folders</div>';
      $$('#fl button').forEach(b => b.onclick = () => { trail.push({ id: b.dataset.id, name: b.dataset.n }); draw(); });
    } catch (e) { $('#fl').innerHTML = `<div class="li">Error: ${esc(e.message)}</div>`; }
  };
  draw();
}

/* ---------- audio player ---------- */
const audio = $('#audio');
const P = {
  book: null, i: 0, sleepT: null, sleepAt: 0, sleepMode: null, sleepLen: 0, boost: 1, ctx: null, gain: null, lastSave: 0, needResume: false, pendingSeek: null,
  async load(b, { autoplay = true, track, time } = {}) {
    if (this.book && this.book.id !== b.id) this.saveProgress();
    const p = prog(b.id) || {};
    this.book = b; this.i = Math.min(track ?? p.track ?? 0, b.files.length - 1);
    const t = time ?? (p.finished ? 0 : p.time ?? 0);
    audio.defaultPlaybackRate = audio.playbackRate = p.speed || S.settings.speed || 1;
    await this.setTrack(this.i, t, autoplay);
    this.media(); renderMini(); this.render(); this.probeDurations(b);
  },
  async setTrack(i, t = 0, play = true) {
    this.i = i; const f = this.book.files[i];
    try { audio.src = await fileURL(f); } catch (e) { toast(e.message === 'local-missing' ? 'Re-open the folder on this device' : 'Could not load: ' + e.message); return; }
    this.pendingSeek = t;
    const rate = audio.playbackRate;
    audio.onloadedmetadata = () => {
      if (this.pendingSeek) { audio.currentTime = Math.min(this.pendingSeek, Math.max(0, audio.duration - 1)); this.pendingSeek = null; }
      audio.playbackRate = rate;
      const d = S.durs[this.book.id] = S.durs[this.book.id] || []; if (isFinite(audio.duration)) d[i] = audio.duration;
      this.render();
    };
    if (play) { try { await audio.play(); } catch (e) { if (e.name !== 'AbortError') console.warn(e); } }
    this.render();
    // keep the next chapters in a small cache so playback continues even if the sign-in token expires (screen-off listening)
    this.book.files.slice(i + 1, i + 3).forEach((nf, k) => setTimeout(() => prefetch(nf), 4000 + k * 3000));
  },
  toggle() { if (!this.book) return; audio.paused ? audio.play().catch(e => toast('Playback error: ' + e.message)) : audio.pause(); },
  skip(s) { if (!this.book) return; let t = audio.currentTime + s; if (t < 0 && this.i > 0) { const pd = (S.durs[this.book.id] || [])[this.i - 1] || 0; this.setTrack(this.i - 1, Math.max(0, pd + t), !audio.paused); return; } if (isFinite(audio.duration) && t > audio.duration) { this.next(); return; } audio.currentTime = Math.max(0, t); this.saveProgress(); },
  next() { if (this.i < this.book.files.length - 1) this.setTrack(this.i + 1, 0, true); },
  prev() { if (audio.currentTime > 5 || this.i === 0) audio.currentTime = 0; else this.setTrack(this.i - 1, 0, true); },
  pct() {
    const b = this.book; if (!b) return 0; const d = S.durs[b.id] || []; const n = b.files.length;
    const all = d.length === n && d.every(x => x > 0);
    if (all) { const tot = d.reduce((a, x) => a + x, 0); const before = d.slice(0, this.i).reduce((a, x) => a + x, 0); return (before + audio.currentTime) / tot; }
    return (this.i + (audio.duration ? audio.currentTime / audio.duration : 0)) / n;
  },
  saveProgress() {
    if (!this.book || !audio.src) return;
    const p = S.progress[this.book.id] || {};
    const fin = this.i === this.book.files.length - 1 && audio.duration && audio.currentTime > audio.duration - 3;
    S.progress[this.book.id] = Object.assign(p, { type: 'audio', track: this.i, time: audio.currentTime || 0, pct: fin ? 1 : this.pct(), speed: audio.playbackRate, updated: Date.now(), finished: fin || (p.finished && this.pct() > 0.98), finishedAt: fin ? p.finishedAt || Date.now() : p.finishedAt });
    saveState();
  },
  media() {
    if (!('mediaSession' in navigator) || !this.book) return;
    const m = meta(this.book);
    navigator.mediaSession.metadata = new MediaMetadata({ title: chapName(this.book, this.i), artist: m.author, album: m.title, artwork: COVERS[this.book.id] ? [{ src: COVERS[this.book.id], sizes: '360x360', type: 'image/jpeg' }] : [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { } };
    h('play', () => audio.play()); h('pause', () => audio.pause());
    h('seekbackward', () => this.skip(-CFG.skipB)); h('seekforward', () => this.skip(CFG.skipF));
    h('previoustrack', () => this.prev()); h('nexttrack', () => this.next());
    h('seekto', e => { audio.currentTime = e.seekTime; });
  },
  open() { $('#player').classList.remove('hide'); this.render(); history.pushState({ o: 'player' }, ''); },
  close() { $('#player').classList.add('hide'); },
  render() {
    const b = this.book; if (!b) return; const m = meta(b);
    $('#pCover').innerHTML = coverHTML(b);
    $('#pTitle').textContent = m.title; $('#pChap').textContent = chapName(b, this.i) + (b.files.length > 1 ? ` · ${this.i + 1}/${b.files.length}` : '');
    $('#pPlay').textContent = audio.paused ? '▶' : '⏸';
    const rt = audio.playbackRate || 1; $('#pSpeed b').textContent = (Number.isInteger(rt) ? rt.toFixed(1) : String(+rt.toFixed(2))) + '×';
    $('#pSleep b').textContent = this.sleepMode ? (this.sleepMode === 'chapter' ? 'ch' : fmtT((this.sleepAt - Date.now()) / 1000)) : '☾';
    $('#pSleep').classList.toggle('on', !!this.sleepMode);
    $('#pBoost b').textContent = this.boost > 1 ? this.boost + '×' : '🔊'; $('#pBoost').classList.toggle('on', this.boost > 1);
    $('#pDl b').textContent = OFF.has(b.files[0].id) ? '✓' : b.local ? '📱' : '⬇';
    this.time();
  },
  time() {
    const b = this.book; if (!b) return;
    const d = audio.duration || 0, c = audio.currentTime || 0;
    const sk = $('#pSeek'); if (!sk._drag) { sk.value = d ? c / d * 1000 : 0; sk.style.setProperty('--p', (d ? c / d * 100 : 0) + '%'); }
    $('#pCur').textContent = fmtT(c); $('#pLeft').textContent = '-' + fmtT((d - c) / (audio.playbackRate || 1));
    const tot = totalDur(b);
    $('#pTotal').textContent = tot ? `${Math.round(this.pct() * 100)}% of book · ${fmtDur(remainingAudio(b) / (audio.playbackRate || 1))} left at ${audio.playbackRate}×` : `${Math.round(this.pct() * 100)}% of book`;
    const mp = $('#mini .prog'); if (mp) mp.style.width = (this.pct() * 100) + '%';
    const mb = $('#miniPlay'); if (mb) mb.textContent = audio.paused ? '▶' : '⏸';
    if ('mediaSession' in navigator && d && isFinite(d)) try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(c, d), playbackRate: audio.playbackRate || 1 }); } catch { }
  },
  updSkip() { $('#pBackN').textContent = CFG.skipB; $('#pFwdN').textContent = CFG.skipF; },
  setSleep(mode) {
    clearInterval(this.sleepT); this.sleepMode = null; audio.volume = 1; removeEventListener('devicemotion', this.shake);
    if (mode) {
      this.sleepMode = mode;
      if (mode !== 'chapter') { this.sleepLen = mode * 60000; this.sleepAt = Date.now() + this.sleepLen; }
      this.sleepT = setInterval(() => {
        if (this.sleepMode === 'chapter') return;
        const left = this.sleepAt - Date.now();
        if (left < 15000 && left > 0) audio.volume = Math.max(0.05, left / 15000);
        if (left <= 0) { audio.pause(); audio.volume = 1; this.setSleep(null); this.saveProgress(); }
        this.render();
      }, 1000);
      addEventListener('devicemotion', this.shake);
      toast(mode === 'chapter' ? 'Sleeping at end of chapter' : `Sleep timer: ${mode} min · shake phone to extend`);
    }
    this.render();
  },
  shake: e => {
    const a = e.accelerationIncludingGravity; if (!a || !P.sleepMode || P.sleepMode === 'chapter') return;
    const g = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
    if (g > 24 && Date.now() - (P._lastShake || 0) > 3000) { P._lastShake = Date.now(); P.sleepAt = Date.now() + P.sleepLen; audio.volume = 1; if (navigator.vibrate) navigator.vibrate(80); toast('Sleep timer extended'); }
  },
  setBoost() {
    const lv = [1, 1.5, 2, 3]; this.boost = lv[(lv.indexOf(this.boost) + 1) % lv.length];
    try {
      if (!this.ctx) { this.ctx = new AudioContext(); const src = this.ctx.createMediaElementSource(audio); this.gain = this.ctx.createGain(); src.connect(this.gain).connect(this.ctx.destination); }
      this.ctx.resume(); this.gain.gain.value = this.boost;
    } catch (e) { toast('Boost not available: ' + e.message); this.boost = 1; }
    this.render();
  },
  resumeAfterAuth() { this.needResume = false; if (!this.book) return; const t = audio.currentTime; this.setTrack(this.i, t, true); },
  async probeDurations(b) {
    const d = S.durs[b.id] = S.durs[b.id] || [];
    if (b.files.length < 2 || b.files.every((f, i) => d[i] > 0)) return;
    for (let i = 0; i < b.files.length; i++) {
      if (d[i] > 0 || this.book !== b) continue;
      try {
        const a = new Audio(); a.preload = 'metadata'; a.src = await fileURL(b.files[i]);
        await new Promise((res) => { a.onloadedmetadata = res; a.onerror = res; setTimeout(res, 15000); });
        if (isFinite(a.duration) && a.duration > 0) d[i] = a.duration; a.removeAttribute('src'); a.load();
      } catch { }
    }
    saveState(); this.render();
  }
};
async function prefetch(f) {
  try {
    if (f.local || OFF.has(f.id) || !swReady() || (f.size || 0) > 150e6 || !tokenOK()) return;
    const c = await caches.open('pustak-tmp'); const key = './stream/' + f.id;
    if (await c.match(key)) return;
    postToken(); const r = await fetch(key); if (!r.ok) return; await c.put(key, r);
    const keys = await c.keys(); for (const k of keys.slice(0, Math.max(0, keys.length - 4))) await c.delete(k);
  } catch (e) { console.warn('prefetch', e); }
}
function chapName(b, i) {
  const f = b.files[i]; if (!f) return '';
  if (b.files.length === 1) return meta(b).title;
  let n = f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
  const t = meta(b).title; if (t && n.toLowerCase().startsWith(t.toLowerCase())) n = n.slice(t.length).replace(/^[\s\-–:]+/, '') || n;
  return n || `Part ${i + 1}`;
}
function remainingAudio(b) {
  const d = S.durs[b.id] || []; const p = prog(b.id) || {}; const tot = totalDur(b);
  if (P.book === b) { const before = d.slice(0, P.i).reduce((a, x) => a + (x || 0), 0); return Math.max(0, tot - before - audio.currentTime); }
  if (!tot) return 0; return Math.max(0, tot * (1 - (p.pct || 0)));
}
audio.addEventListener('timeupdate', () => {
  P.time();
  if (Date.now() - P.lastSave > 5000) { P.lastSave = Date.now(); P.saveProgress(); }
});
['play', 'pause'].forEach(ev => audio.addEventListener(ev, () => { P.render(); renderMini(); if (ev === 'pause') P.saveProgress(); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing'; }));
audio.addEventListener('ended', () => {
  if (P.sleepMode === 'chapter') { P.setSleep(null); P.saveProgress(); if (P.i < P.book.files.length - 1) { P.i++; P.setTrack(P.i, 0, false); } return; }
  if (P.i < P.book.files.length - 1) P.setTrack(P.i + 1, 0, true);
  else { P.saveProgress(); S.progress[P.book.id].finished = true; S.progress[P.book.id].pct = 1; S.progress[P.book.id].finishedAt = S.progress[P.book.id].finishedAt || Date.now(); saveState(); toast('🎉 Finished ' + meta(P.book).title); renderAll(); }
});
audio.addEventListener('error', () => {
  if (!P.book || !audio.src) return;
  if (!P.book.local && !tokenOK()) { P.needResume = true; toast('Google sign-in expired', { action: 'Reconnect', fn: () => signIn('').then(() => P.resumeAfterAuth()) }); }
  else toast('Could not play this file (format or connection problem)');
});
audio.addEventListener('ratechange', () => P.render());
const seek = $('#pSeek');
seek.addEventListener('input', () => { seek._drag = true; seek.style.setProperty('--p', seek.value / 10 + '%'); $('#pCur').textContent = fmtT(seek.value / 1000 * (audio.duration || 0)); });
seek.addEventListener('change', () => { seek._drag = false; if (audio.duration) audio.currentTime = seek.value / 1000 * audio.duration; P.saveProgress(); });
$('#pPlay').onclick = () => P.toggle(); $('#pBack').onclick = () => P.skip(-CFG.skipB); $('#pFwd').onclick = () => P.skip(CFG.skipF);
$('#pNext').onclick = () => P.next(); $('#pPrev').onclick = () => P.prev();
$('#pClose').onclick = () => history.back();
$('#pSpeed').onclick = () => {
  const cur = audio.playbackRate;
  const sp = [0.75, 0.9, 1, 1.1, 1.2, 1.25, 1.3, 1.4, 1.5, 1.6, 1.75, 2, 2.25, 2.5, 3];
  sheet(`<h3>Playback speed</h3><div style="text-align:center;font-size:30px;font-weight:800" id="spv">${cur.toFixed(2)}×</div>
    <input type="range" id="spr" min="0.5" max="3.5" step="0.05" value="${cur}"><div class="opt">${sp.map(s => `<button class="chip ${Math.abs(s - cur) < .01 ? 'on' : ''}" data-s="${s}">${s}×</button>`).join('')}</div>
    <label class="row small"><input type="checkbox" id="spdef" style="width:auto"> Use as default for all books</label>`, s => {
    const set = v => { audio.playbackRate = v; audio.defaultPlaybackRate = v; $('#spv', s).textContent = v.toFixed(2) + '×'; if ($('#spdef', s).checked) setSetting('speed', v); P.saveProgress(); };
    $('#spr', s).oninput = e => set(+e.target.value);
    $$('[data-s]', s).forEach(b => b.onclick = () => { set(+b.dataset.s); $('#spr', s).value = b.dataset.s; $$('[data-s]', s).forEach(x => x.classList.toggle('on', x === b)); });
  });
};
$('#pSleep').onclick = () => sheet(`<h3>Sleep timer</h3><div class="list">${[5, 10, 15, 30, 45, 60, 90].map(m => `<button data-m="${m}">☾ ${m} minutes</button>`).join('')}<button data-m="chapter">☾ End of this chapter</button>${P.sleepMode ? '<button data-m="off">✕ Turn off</button>' : ''}</div><p class="small muted">Shake the phone to restart the timer. Volume fades out in the last 15 s.</p>`, s =>
  $$('[data-m]', s).forEach(b => b.onclick = () => { const m = b.dataset.m; P.setSleep(m === 'off' ? null : m === 'chapter' ? 'chapter' : +m); closeSheet(); }));
$('#pChaps').onclick = () => {
  const b = P.book; const d = S.durs[b.id] || [];
  sheet(`<h3>Chapters</h3><div class="list">${b.files.map((f, i) => `<button class="li ${i === P.i ? 'cur' : ''}" data-i="${i}"><span class="small muted" style="width:26px">${i + 1}</span><span class="grow">${esc(chapName(b, i))}</span><span class="small muted">${d[i] ? fmtT(d[i]) : ''}</span></button>`).join('')}</div>`, s => {
    $$('[data-i]', s).forEach(x => x.onclick = () => { P.setTrack(+x.dataset.i, 0, true); closeSheet(); });
    const c = $('.cur', s); if (c) c.scrollIntoView({ block: 'center' });
  });
};
$('#pMark').onclick = () => {
  const b = P.book; const t = audio.currentTime;
  sheet(`<h3>Bookmark at ${fmtT(t)}</h3><div class="small muted">${esc(chapName(b, P.i))}</div><label class="f">Note (optional)</label><textarea id="bmN" placeholder="What's important here?"></textarea><div class="row" style="margin-top:12px"><button class="btn pri" id="bmS">Save bookmark</button></div>`, s => {
    $('#bmS', s).onclick = () => {
      (S.bookmarks[b.id] = S.bookmarks[b.id] || []).push({ id: uid(), track: P.i, time: t, label: `${chapName(b, P.i)} · ${fmtT(t)}`, note: $('#bmN', s).value.trim(), created: Date.now() });
      saveState(); closeSheet(); toast('Bookmarked');
    };
  });
};
$('#pMarks').onclick = () => bookmarksSheet(P.book);
function bookmarksSheet(b) {
  const arr = (S.bookmarks[b.id] || []).slice().sort((x, y) => (x.track ?? 0) - (y.track ?? 0) || (x.time ?? 0) - (y.time ?? 0) || (x.pct ?? 0) - (y.pct ?? 0));
  sheet(`<h3>Bookmarks</h3>${arr.length ? `<div class="list">${arr.map(m => `<div class="li"><button class="grow" style="text-align:left" data-go="${m.id}"><div>${esc(m.label)}</div>${m.note ? `<div class="small" style="color:var(--ac2)">${esc(m.note)}</div>` : ''}<div class="small muted">${ago(m.created)}</div></button><button class="ibtn" data-del="${m.id}">🗑</button></div>`).join('')}</div>` : '<p class="muted">No bookmarks yet.</p>'}`, s => {
    $$('[data-go]', s).forEach(x => x.onclick = () => { const m = arr.find(a => a.id === x.dataset.go); closeSheet(); if (b.type === 'audio') P.setTrack(m.track, m.time, true); else R.goTo(m); });
    $$('[data-del]', s).forEach(x => x.onclick = () => { S.bookmarks[b.id] = (S.bookmarks[b.id] || []).filter(a => a.id !== x.dataset.del); S.deleted[x.dataset.del] = Date.now(); saveState(); bookmarksSheet(b); });
  });
}
$('#pBoost').onclick = () => P.setBoost();
$('#pDl').onclick = () => { if (!P.book.local) toggleOffline(P.book).then(() => P.render()); };
$('#pRead').onclick = () => {
  const eb = matchBook(P.book, 'ebook');
  if (!eb) return toast('No matching ebook found. Give the ebook the same title to read along.', { ms: 4000 });
  openReader(eb, { alongside: true });
};
$('#pAI').onclick = () => aiAudioMenu(P.book);
$('#pMore').onclick = () => bookSheet(P.book);
function normT(s) { return String(s || '').toLowerCase().replace(/\b(unabridged|audiobook|audio|ebook|edition|the|a|an)\b/g, '').replace(/[^a-z0-9]/g, ''); }
function matchBook(b, kind) {
  const t = normT(meta(b).title); if (t.length < 3) return null;
  return LIB.books.find(x => x !== b && x.type !== 'link' && (kind === 'ebook' ? x.type !== 'audio' : x.type === 'audio') && (normT(meta(x).title) === t || (t.length > 6 && (normT(meta(x).title).includes(t) || t.includes(normT(meta(x).title)) && normT(meta(x).title).length > 6))));
}
function renderMini() {
  const m = $('#mini');
  if (!P.book) { m.classList.add('hide'); document.documentElement.style.setProperty('--mini', '0px'); return; }
  const b = P.book, mt = meta(b);
  m.classList.remove('hide'); document.documentElement.style.setProperty('--mini', '70px');
  m.innerHTML = `${COVERS[b.id] ? `<img src="${COVERS[b.id]}">` : `<div class="mc">${genCover(b)}</div>`}
    <div class="mt"><div style="font-weight:600;font-size:14px">${esc(mt.title)}</div><div class="small muted">${esc(chapName(b, P.i))}</div></div>
    <button class="ibtn" id="miniBack">↺</button><button class="ibtn" id="miniPlay" style="background:var(--ac);color:#1a1205">${audio.paused ? '▶' : '⏸'}</button><div class="prog" style="width:${P.pct() * 100}%"></div>`;
  m.onclick = e => { if (!e.target.closest('button')) P.open(); };
  $('#miniPlay').onclick = () => P.toggle(); $('#miniBack').onclick = () => P.skip(-CFG.skipB);
}
addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input,textarea,select')) return;
  if (!$('#reader').classList.contains('hide')) return;
  if (e.code === 'Space' && P.book) { e.preventDefault(); P.toggle(); }
  if (e.key === 'ArrowLeft' && P.book && !$('#player').classList.contains('hide')) P.skip(-CFG.skipB);
  if (e.key === 'ArrowRight' && P.book && !$('#player').classList.contains('hide')) P.skip(CFG.skipF);
});
// Android back button closes overlays
addEventListener('popstate', () => {
  if (!$('#sheetWrap').classList.contains('hide')) { closeSheet(); history.pushState({}, ''); return; }
  if (!$('#reader').classList.contains('hide')) { closeReader(); return; }
  if (!$('#player').classList.contains('hide')) { P.close(); return; }
});

/* ---------- boot ---------- */
async function boot() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    try { await navigator.serviceWorker.register('sw.js'); } catch (e) { console.warn('sw', e); }
    navigator.serviceWorker.addEventListener('controllerchange', postToken);
  }
  try { Object.entries(await IDB.all('cover:')).forEach(([k, v]) => COVERS[k.slice(6)] = v); } catch (e) { console.warn('idb', e); }
  if (window.PUSTAK_DEMO && window.loadDemo) { try { await loadDemo(); } catch (e) { console.warn('demo', e); } }
  try { await hydrateDevice(); } catch (e) { console.warn('device books', e); }
  sharedFiles();
  P.updSkip(); renderSync(); go('home');
  // resume the last audiobook in the mini player (paused)
  const lastAudio = LIB.books.filter(b => b.type === 'audio' && prog(b.id) && !prog(b.id).finished).sort((a, b) => prog(b.id).updated - prog(a.id).updated)[0];
  if (CFG.clientId) {
    await initAuth();
    if (tokenOK()) { postToken(); syncNow().then(() => { if (!LIB.books.length && CFG.rootId) scanDrive(); else if (Date.now() - LIB.scanned > 86400000 && CFG.rootId) scanDrive(); coverQueue(); }); }
  }
  if (lastAudio && !lastAudio.local) { P.book = lastAudio; P.i = prog(lastAudio.id).track || 0; renderMini(); P._lazy = true; }
  setInterval(() => { const c = $('#rClock'); if (c) c.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }, 15000);
}
// mini player restored at boot only loads audio on first play
const _toggle = P.toggle.bind(P);
P.toggle = function () { if (this._lazy) { this._lazy = false; const b = this.book; this.book = null; return this.load(b, { autoplay: true }); } return _toggle(); };
const _open = P.open.bind(P);
P.open = function () { if (this._lazy) { this._lazy = false; const b = this.book; this.book = null; this.load(b, { autoplay: false }).then(() => _open()); return; } _open(); };
addEventListener('load', boot);
