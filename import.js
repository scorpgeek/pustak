/* Pustak — importing books (to Google Drive or this device), Android share target, drag & drop, Kindle clippings */
'use strict';

/* ---------- storage on this device (Origin Private File System, falling back to IndexedDB) ---------- */
const DEV = {
  _d: undefined,
  async dir() {
    if (this._d !== undefined) return this._d;
    try { const r = await navigator.storage.getDirectory(); this._d = await r.getDirectoryHandle('books', { create: true }); } catch { this._d = null; }
    return this._d;
  },
  key: id => id.replace(/[^\w.-]/g, '_'),
  async put(id, blob) {
    const d = await this.dir();
    if (d) { try { const fh = await d.getFileHandle(this.key(id), { create: true }); const w = await fh.createWritable(); await w.write(blob); await w.close(); return; } catch (e) { console.warn('opfs write', e); } }
    await IDB.set('blob:' + id, blob);
  },
  async get(id) {
    const d = await this.dir();
    if (d) { try { return await (await d.getFileHandle(this.key(id))).getFile(); } catch { } }
    return IDB.get('blob:' + id);
  },
  async del(id) { const d = await this.dir(); if (d) try { await d.removeEntry(this.key(id)); } catch { } await IDB.del('blob:' + id).catch(() => { }); }
};
async function hydrateDevice() {
  for (const b of LIB.books.filter(b => b.dev)) for (const f of [...b.files, ...(b.coverId ? [{ id: b.coverId }] : [])]) {
    if (LOCAL[f.id]) continue;
    const blob = await DEV.get(f.id).catch(() => null);
    if (blob) LOCAL[f.id] = blob instanceof File ? blob : new File([blob], f.name || 'file', { type: blob.type });
  }
}
async function removeFromDevice(b) {
  for (const f of b.files) { await DEV.del(f.id); delete LOCAL[f.id]; }
  if (b.coverId) await DEV.del(b.coverId);
  LIB.books = LIB.books.filter(x => x.id !== b.id); saveLib(); renderAll(); toast('Removed from this device');
}
navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => { });

/* ---------- reading what the person picked ---------- */
const EBOOK_RX = /\.(epub|pdf)$/i;
async function expandEntries(entries) {
  const out = [];
  for (const en of entries) {
    if (/\.zip$/i.test(en.file.name)) {
      try {
        const zip = await JSZip.loadAsync(en.file); const base = en.path.replace(/\.zip$/i, '');
        for (const z of Object.values(zip.files)) {
          if (z.dir || /(^|\/)(__MACOSX|\.)/.test(z.name)) continue;
          const nm = z.name.split('/').pop();
          if (AUDIO_EXT.test(nm) || EBOOK_RX.test(nm) || IMG_EXT.test(nm)) out.push({ path: base + '/' + z.name, file: new File([await z.async('blob')], nm, { type: mimeOf(nm) }) });
        }
      } catch (e) { toast('Could not open ' + en.file.name); }
    } else out.push(en);
  }
  return out;
}
function mimeOf(n) {
  const e = n.split('.').pop().toLowerCase();
  return { epub: 'application/epub+zip', pdf: 'application/pdf', mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[e] || 'application/octet-stream';
}
// Turn picked files into import items: one per ebook, one per audiobook (files grouped by folder)
async function planItems(entries) {
  const items = []; const dirOf = p => p.split('/').slice(0, -1).join('/');
  const audio = entries.filter(e => AUDIO_EXT.test(e.file.name)), imgs = entries.filter(e => IMG_EXT.test(e.file.name));
  for (const e of entries.filter(e => EBOOK_RX.test(e.file.name))) {
    const type = /\.pdf$/i.test(e.file.name) ? 'pdf' : 'epub'; let { title, author } = parseName(e.file.name, true);
    if (type === 'epub') { try { const bk = ePub(await e.file.arrayBuffer()); const m = await bk.loaded.metadata; if (m.title) title = m.title; if (m.creator) author = m.creator; bk.destroy(); } catch { } }
    items.push({ kind: type, title, author, files: [e.file] });
  }
  for (const e of audio.filter(e => /\.m4b$/i.test(e.file.name))) {
    const c = imgs.find(i => dirOf(i.path) === dirOf(e.path));
    items.push({ kind: 'audio', ...parseName(e.file.name), files: [e.file], cover: c && c.file });
  }
  const groups = {};
  for (const e of audio.filter(e => !/\.m4b$/i.test(e.file.name))) (groups[dirOf(e.path)] = groups[dirOf(e.path)] || []).push(e);
  for (const [dir, list] of Object.entries(groups)) {
    list.sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }));
    const c = pickCover(imgs.filter(i => dirOf(i.path) === dir).map(i => ({ name: i.file.name, file: i.file })));
    const segs = dir ? dir.split('/').reverse() : [list[0].file.name.replace(/^\d+[\s._-]*/, '')];
    items.push({ kind: 'audio', ...guessName(segs), files: list.map(e => e.file), cover: c && c.file });
  }
  return items;
}

// "Author - Title" or "Title - Author"? A side with initials or 2–3 capitalised words looks like a person.
function guessName(segs) {
  const seg = segs.find(x => / [-–—] /.test(x)) || segs[0];
  const parts = seg.replace(/\.(mp3|m4b|m4a|zip)$/i, '').split(/\s+[-–—]\s+/);
  if (parts.length < 2) return { title: parts[0].trim(), author: '' };
  const person = t => /\b[A-Z]\.\s?/.test(t) || (/^([A-Z][a-z'’.-]+\s?){2,3}$/.test(t.trim()) && t.split(/\s+/).length <= 3);
  const L = parts[0].trim(), Rt = parts.slice(1).join(' - ').trim();
  const ini = t => /(^|\s)[A-Z]\.(\s|$)/.test(t);
  const titleFirst = ini(Rt) && !ini(L) ? true : ini(L) && !ini(Rt) ? false : person(Rt) && !person(L);
  return titleFirst ? { title: L, author: Rt } : { title: Rt, author: L };
}

/* ---------- the import sheet ---------- */
async function importFiles(entries) {
  if (!entries.length) return;
  const clip = entries.find(e => /clippings.*\.txt$/i.test(e.file.name)); if (clip) importClippings(clip.file);
  const back = entries.find(e => /\.json$/i.test(e.file.name)); if (back) { try { mergeState(JSON.parse(await back.file.text())); saveState(); toast('Backup imported'); } catch { toast('Not a Pustak backup file'); } }
  entries = entries.filter(e => !/\.(txt|json)$/i.test(e.file.name));
  if (!entries.length) return;
  sheet('<h3>Add books</h3><div class="li"><span class="spin"></span> Reading files…</div>');
  const items = await planItems(await expandEntries(entries));
  if (!items.length) { sheet('<h3>Add books</h3><p class="muted">No EPUB, PDF or audio files found. Supported: .epub .pdf .mp3 .m4a .m4b .ogg .opus .wav .flac and .zip.</p>'); return; }
  for (const it of items) { it.dup = LIB.books.some(b => b.type !== 'link' && (b.type === 'audio') === (it.kind === 'audio') && normT(meta(b).title) === normT(it.title)); it.on = !it.dup; }
  const canDrive = CFG.signedIn && !window.PUSTAK_DEMO;
  let dest = canDrive ? 'drive' : 'device';
  const total = items.reduce((a, it) => a + it.files.reduce((s, f) => s + f.size, 0), 0);
  const draw = () => sheet(`<h3>Add ${items.length} book${items.length > 1 ? 's' : ''}</h3>
    <label class="f" style="margin-top:0">Save to</label>
    <div class="opt"><button class="chip ${dest === 'drive' ? 'on' : ''}" data-d="drive" ${canDrive ? '' : 'disabled style="opacity:.45"'}>☁ Google Drive · all devices</button><button class="chip ${dest === 'device' ? 'on' : ''}" data-d="device">📱 This device only</button></div>
    <p class="small muted">${dest === 'drive' ? 'Uploads to a "Pustak Imports" folder in your Drive (it is scanned automatically). ' : 'Stored inside the app on this device; works offline. '}${(total / 1048576).toFixed(total > 1e8 ? 0 : 1)} MB in total.${canDrive ? '' : ' Connect Google Drive in Settings to sync imports to all devices.'}</p>
    <div id="impList">${items.map((it, i) => `<div class="card imp" data-i="${i}" style="margin-bottom:8px;padding:10px 12px">
      <div class="row"><span class="badge" style="position:static">${it.kind === 'audio' ? '🎧 ' + it.files.length + ' file' + (it.files.length > 1 ? 's' : '') : it.kind.toUpperCase()}</span><span class="small muted grow">${(it.files.reduce((s, f) => s + f.size, 0) / 1048576).toFixed(1)} MB${it.dup ? ' · <span style="color:var(--ac2)">already in your library</span>' : ''}</span><span class="small st"></span><input type="checkbox" class="ion" ${it.on ? 'checked' : ''} style="width:22px;height:22px" title="Import this"></div>
      <div class="row" style="margin-top:6px"><input class="it" value="${esc(it.title)}" placeholder="Title"><input class="ia" value="${esc(it.author)}" placeholder="Author" style="max-width:40%"></div></div>`).join('')}</div>
    <button class="btn pri" id="impGo" style="width:100%;margin-top:6px">Import</button>`, s => {
    $$('[data-d]', s).forEach(b => b.onclick = () => { if (b.disabled) return; dest = b.dataset.d; draw(); });
    $('#impGo', s).onclick = async () => {
      $$('.imp', s).forEach(c => { const it = items[+c.dataset.i]; it.title = $('.it', c).value.trim() || it.title; it.author = $('.ia', c).value.trim(); it.on = $('.ion', c).checked; });
      $('#impGo', s).disabled = true; $('#impGo', s).textContent = 'Importing…';
      let ok = 0;
      const todo = items.filter(it => it.on);
      for (const [i, it] of items.entries()) {
        if (!it.on) continue;
        const st = $(`.imp[data-i="${i}"] .st`, s); const say = t => { if (st) st.textContent = t; };
        try { const b = dest === 'drive' ? await toDrive(it, say) : await toDevice(it, say); await coverFor(b, it); ok++; say('✓ Added'); }
        catch (e) { console.error(e); say('⚠ ' + (e.message || 'failed').slice(0, 60)); }
      }
      saveLib(); renderAll();
      const g = $('#impGo', s); g.textContent = `✓ Done: ${ok} of ${todo.length} added · Close`; g.disabled = false; g.onclick = closeSheet;
      toast(`${ok} book${ok === 1 ? '' : 's'} added to your library`);
    };
  });
  draw();
}
function cleanName(s) { return String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120); }
async function toDevice(it, say) {
  say('Saving…'); const files = [];
  for (const f of it.files) { const id = 'D:' + uid(); await DEV.put(id, f); LOCAL[id] = f; files.push({ id, name: f.name, size: f.size, mime: f.type, mod: new Date().toISOString(), local: true }); }
  let coverId = null; if (it.cover) { coverId = 'D:' + uid(); await DEV.put(coverId, it.cover); LOCAL[coverId] = it.cover; }
  const b = { id: it.kind === 'audio' && files.length > 1 ? 'D:' + uid() + '/' : files[0].id, type: it.kind, title: it.title, author: it.author, files, coverId, local: true, dev: true, size: files.reduce((a, f) => a + f.size, 0), mod: new Date().toISOString(), path: 'This device' };
  LIB.books.push(b); return b;
}

/* ---------- uploading to Google Drive ---------- */
async function driveFolder(name, parent) {
  const q = `name='${name.replace(/'/g, "\\'")}' and '${parent}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const r = await (await gapi(`files?q=${encodeURIComponent(q)}&fields=files(id)`)).json();
  if (r.files && r.files[0]) return r.files[0].id;
  const c = await (await gapi('files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }) })).json();
  return c.id;
}
async function importRoot() {
  if (CFG.importId) { try { const r = await (await gapi(`files/${CFG.importId}?fields=id,trashed`)).json(); if (!r.trashed) return CFG.importId; } catch { } }
  CFG.importId = await driveFolder('Pustak Imports', 'root'); saveCfg(); return CFG.importId;
}
async function upload(file, name, parent, onPct) {
  if (!tokenOK()) await signIn('');
  const start = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType,modifiedTime', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOK.token, 'Content-Type': 'application/json', 'X-Upload-Content-Type': file.type || mimeOf(name), 'X-Upload-Content-Length': String(file.size) },
    body: JSON.stringify({ name, parents: [parent], mimeType: file.type || mimeOf(name) })
  });
  if (start.status === 403) throw new Error('Drive needs permission to add files: Settings → Disconnect, then Connect again');
  if (!start.ok) throw new Error('Upload failed (' + start.status + ')');
  const session = start.headers.get('Location'); const CH = 8 * 1024 * 1024; let off = 0;
  while (true) {
    const end = Math.min(off + CH, file.size);
    if (!tokenOK()) await signIn('');
    const r = await fetch(session, { method: 'PUT', headers: { 'Content-Range': `bytes ${off}-${end - 1}/${file.size}` }, body: file.slice(off, end) });
    if (r.status === 308) { const rg = r.headers.get('Range'); off = rg ? +rg.split('-')[1] + 1 : end; onPct(off / file.size); continue; }
    if (!r.ok) throw new Error('Upload stopped (' + r.status + ')');
    onPct(1); return r.json();
  }
}
async function toDrive(it, say) {
  const root = await importRoot(); const done = [];
  const totalSize = it.files.reduce((a, f) => a + f.size, 0); let sent = 0;
  const pct = (f, p) => say('Uploading ' + Math.round((sent + f.size * p) / totalSize * 100) + '%');
  if (it.kind !== 'audio') {
    const parent = await driveFolder('Ebooks', root); const f = it.files[0]; const ext = f.name.split('.').pop();
    const r = await upload(f, cleanName(`${it.title}${it.author ? ' - ' + it.author : ''}`) + '.' + ext, parent, p => pct(f, p));
    const b = { id: r.id, type: it.kind, title: it.title, author: it.author, files: [{ id: r.id, name: r.name, size: +r.size || f.size, mod: r.modifiedTime }], local: false, size: f.size, mod: r.modifiedTime, path: 'Pustak Imports/Ebooks' };
    LIB.books.push(b); return b;
  }
  const aud = await driveFolder('Audiobooks', root);
  const folderName = cleanName(`${it.author ? it.author + ' - ' : ''}${it.title}`);
  const single = it.files.length === 1 && /\.m4b$/i.test(it.files[0].name); // a lone .m4b sits in Audiobooks; anything else gets its own folder
  const parent = single ? aud : await driveFolder(folderName, aud);
  for (const f of it.files) { const r = await upload(f, single ? folderName + '.' + f.name.split('.').pop() : f.name, parent, p => pct(f, p)); sent += f.size; done.push({ id: r.id, name: r.name, size: +r.size || f.size, mod: r.modifiedTime }); }
  let coverId = null; if (it.cover) { const r = await upload(it.cover, 'cover.' + (it.cover.name.split('.').pop() || 'jpg'), parent, () => { }); coverId = r.id; }
  const b = { id: single ? done[0].id : parent, type: 'audio', title: it.title, author: it.author, files: done, coverId, local: false, size: totalSize, mod: new Date().toISOString(), path: 'Pustak Imports/Audiobooks' };
  LIB.books.push(b); return b;
}
async function coverFor(b, it) {
  try {
    if (it.cover) return setCover(b.id, await shrinkToDataURL(it.cover));
    if (b.type !== 'epub' && window.realCoverFor && await realCoverFor(b)) return;
    const f = it.files[0];
    if (b.type === 'epub') { const bk = ePub(await f.arrayBuffer()); return setCover(b.id, await epubCover(b, bk).finally(() => bk.destroy())); }
    if (b.type === 'pdf') {
      const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise; const page = await pdf.getPage(1);
      const vp = page.getViewport({ scale: 1 }); const v2 = page.getViewport({ scale: 360 / Math.max(vp.width, vp.height) });
      const c = document.createElement('canvas'); c.width = v2.width; c.height = v2.height; await page.render({ canvasContext: c.getContext('2d'), viewport: v2 }).promise; pdf.destroy();
      return setCover(b.id, c.toDataURL('image/jpeg', 0.8));
    }
  } catch (e) { console.warn('cover', e); }
}

/* ---------- Kindle "My Clippings.txt" ---------- */
async function importClippings(file) {
  const text = (await file.text()).replace(/^﻿/, '');
  const blocks = text.split(/\r?\n==========\r?\n?/); let added = 0, matched = new Set(), books = new Set();
  const have = new Set(S.highlights.map(h => normT(h.title) + '|' + h.text.slice(0, 60)));
  const out = [];
  for (const bl of blocks) {
    const lines = bl.split(/\r?\n/).map(l => l.trim());
    while (lines.length && !lines[0]) lines.shift();
    if (lines.length < 3) continue;
    const head = lines[0], metaL = lines[1], body = lines.slice(2).join(' ').trim(); if (!body) continue;
    const m = /^(.*?)(?:\s*\(([^()]*)\))?$/.exec(head); const title = (m[1] || head).trim(), author = (m[2] || '').replace(/;/g, ', ').trim();
    const isNote = /your note|आपका नोट|note/i.test(metaL) && !/highlight/i.test(metaL), isMark = /bookmark/i.test(metaL) && !/highlight/i.test(metaL);
    if (isMark) continue;
    const loc = (/(?:location|loc\.?|स्थान)\s*([\d-]+)/i.exec(metaL) || [])[1] || ''; const page = (/page\s*([\d-]+)/i.exec(metaL) || [])[1] || '';
    let when = Date.parse(((/added on (.*)$/i.exec(metaL) || [])[1] || '').replace(/^\w+,\s*/, '')); if (!when) when = Date.now();
    if (isNote) {
      const n = parseInt(loc) || 0;
      const prev = out.slice().reverse().find(h => { if (normT(h.title) !== normT(title)) return false; const [a, b] = (h._loc || '').split('-').map(Number); return (a && n >= a && n <= (b || a) + 1) || (page && h.chapter === 'Page ' + page); });
      if (prev) { prev.note = body; continue; }
    }
    const key = normT(title) + '|' + body.slice(0, 60); if (have.has(key)) continue; have.add(key);
    const bk = LIB.books.find(b => b.type !== 'audio' && normT(meta(b).title) === normT(title)) || LIB.books.find(b => normT(meta(b).title) === normT(title));
    if (bk) matched.add(title); books.add(title);
    out.push({ id: uid(), bookId: bk ? bk.id : 'kindle:' + normT(title), title, author, text: isNote ? '' : body, note: isNote ? body : '', chapter: page ? 'Page ' + page : loc ? 'Location ' + loc : 'Kindle', color: 'yellow', cfi: null, page: null, created: when, at: Date.now(), _loc: loc, src: 'kindle' });
  }
  for (const h of out) { delete h._loc; if (!h.text) { h.text = h.note; h.note = ''; } S.highlights.push(h); added++; }
  S.highlights.sort((a, b) => b.created - a.created); saveState(); renderAll();
  toast(added ? `Imported ${added} Kindle highlights from ${books.size} book${books.size === 1 ? '' : 's'}${matched.size ? ` (${matched.size} in your library)` : ''}` : 'No new highlights found in that file', { ms: 5000 });
}

/* ---------- entry points ---------- */
function pickImport() {
  const i = document.createElement('input'); i.type = 'file'; i.multiple = true;
  i.accept = '.epub,.pdf,.mp3,.m4a,.m4b,.aac,.ogg,.opus,.wav,.flac,.zip,.jpg,.jpeg,.png,.txt,.json,application/epub+zip,application/pdf,audio/*';
  i.onchange = () => importFiles([...i.files].map(f => ({ path: f.name, file: f }))); i.click();
}
function pickImportFolder() {
  const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.webkitdirectory = true;
  i.onchange = () => importFiles([...i.files].map(f => ({ path: f.webkitRelativePath || f.name, file: f }))); i.click();
}
function pickClippings() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.txt,text/plain'; i.onchange = () => i.files[0] && importClippings(i.files[0]); i.click(); }
function addBooksSheet() {
  sheet(`<h3>Add books</h3><div class="list">
    <button id="aFiles">📄 Choose files <span class="small muted">&nbsp;EPUB, PDF, MP3, M4B, ZIP</span></button>
    <button id="aFolder">📁 Choose a folder <span class="small muted">&nbsp;e.g. an audiobook folder</span></button>
    <button id="aKindle">❝ Import Kindle highlights <span class="small muted">&nbsp;My Clippings.txt</span></button>
    ${CFG.rootId ? '<button id="aScan">⟳ Rescan my Drive Books folder</button>' : ''}</div>
    <p class="small muted">On a laptop you can also drag files onto the window. On Android, after installing the app, use <b>Share → Pustak</b> from WhatsApp, Telegram or Files.</p>`, s => {
    $('#aFiles', s).onclick = () => { closeSheet(); pickImport(); };
    $('#aFolder', s).onclick = () => { closeSheet(); pickImportFolder(); };
    $('#aKindle', s).onclick = () => { closeSheet(); pickClippings(); };
    const sc = $('#aScan', s); if (sc) sc.onclick = () => { closeSheet(); scanDrive(); };
  });
}
$('#btnAdd').onclick = addBooksSheet;

// drag & drop (files or whole folders)
let dragN = 0;
addEventListener('dragenter', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { dragN++; $('#dropZone').classList.remove('hide'); } });
addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('#dropZone').classList.add('hide'); } });
addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
addEventListener('drop', async e => {
  if (!e.dataTransfer || !e.dataTransfer.files.length) return;
  e.preventDefault(); dragN = 0; $('#dropZone').classList.add('hide');
  const entries = []; const walk = async (en, path) => {
    if (en.isFile) entries.push({ path: path + en.name, file: await new Promise(r => en.file(r)) });
    else if (en.isDirectory) { const rd = en.createReader(); let batch; do { batch = await new Promise(r => rd.readEntries(r)); for (const c of batch) await walk(c, path + en.name + '/'); } while (batch.length); }
  };
  const items = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (items.length) for (const en of items) await walk(en, ''); else for (const f of e.dataTransfer.files) entries.push({ path: f.name, file: f });
  importFiles(entries);
});

// files shared to the installed app (Android share sheet), stashed by the service worker
async function sharedFiles() {
  if (!/[?&]shared=1/.test(location.search)) return;
  try { history.replaceState(null, '', location.pathname); } catch { }
  try {
    const c = await caches.open('pustak-share'); const keys = await c.keys(); const entries = [];
    for (const k of keys) { const r = await c.match(k); const name = decodeURIComponent(r.headers.get('x-name') || 'file'); entries.push({ path: name, file: new File([await r.blob()], name, { type: r.headers.get('content-type') || mimeOf(name) }) }); await c.delete(k); }
    if (entries.length) importFiles(entries);
  } catch (e) { console.warn('share', e); }
}
