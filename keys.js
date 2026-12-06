/* Pustak — page turning with hardware buttons: keyboards, Bluetooth page-turner remotes, headphone/media buttons,
   phone volume keys (via a key-remapping app), plus a key tester. Also: Kindle / Audible "linked" books. */
'use strict';
Object.assign(S.settings, Object.assign({ volReverse: false }, S.settings));
S.links = S.links || {};

/* ---------- keys ---------- */
const NEXT_KEYS = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'j', 'MediaTrackNext', 'MediaFastForward', 'AudioVolumeDown', 'VolumeDown'];
const PREV_KEYS = ['ArrowLeft', 'ArrowUp', 'PageUp', 'p', 'k', 'MediaTrackPrevious', 'MediaRewind', 'AudioVolumeUp', 'VolumeUp', 'Backspace'];
let lastKey = '';
function readerKey(e) {
  lastKey = e.key + (e.code && e.code !== e.key ? ' (' + e.code + ')' : ''); const kt = $('#keyTest'); if (kt) kt.textContent = lastKey;
  if (!R.b || (e.target && e.target.closest && e.target.closest('input,textarea,select'))) return;
  if (!$('#sheetWrap').classList.contains('hide')) { if (e.key === 'Escape') closeSheet(); return; }
  let k = e.key; if (S.settings.volReverse && /Volume/.test(k)) k = /Up/.test(k) ? 'AudioVolumeDown' : 'AudioVolumeUp';
  if (k === ' ' && e.shiftKey) k = 'PageUp';
  if (NEXT_KEYS.includes(k)) { e.preventDefault(); pageNext(); toggleUI(false); }
  else if (PREV_KEYS.includes(k)) { e.preventDefault(); pagePrev(); toggleUI(false); }
  else if (k === 'MediaPlayPause' || k === 'MediaPlay' || k === 'MediaPause') { e.preventDefault(); A.on ? (A.paused = !A.paused, autoBar()) : autoStart(); }
  else if (k === 'b') toggleBookmark(); else if (k === 'd') dayNight(); else if (k === 'm') toggleUI(); else if (k === 'Escape') history.back();
}
// replaces the old key handler (it ran on key-up); now one key-down handler for the window and every book page
function keyNav() { }
addEventListener('keydown', readerKey);
const _bindCE = bindContentEvents;
window.bindContentEvents = function (contents) { _bindCE(contents); contents.document.addEventListener('keydown', readerKey); };

/* ---------- remote mode: headphone buttons, Bluetooth remotes, smartwatch & notification buttons turn pages ---------- */
let remoteAudio = null;
function silentWav(sec = 12) {
  const rate = 8000, n = rate * sec, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128); return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
async function remoteOn() {
  if (P.book && !audio.paused) return toast('Pause the audiobook first: its buttons control the player');
  remoteAudio = remoteAudio || Object.assign(new Audio(silentWav()), { loop: true });
  try { await remoteAudio.play(); } catch (e) { return toast('Could not start remote mode: ' + e.message); }
  R.remote = true; const m = meta(R.b);
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: m.title, artist: 'Pustak page turner', album: R.chapter || '', artwork: COVERS[R.b.id] ? [{ src: COVERS[R.b.id], sizes: '360x360', type: 'image/jpeg' }] : [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { } };
    h('nexttrack', () => pageNext()); h('previoustrack', () => pagePrev()); h('seekforward', () => pageNext()); h('seekbackward', () => pagePrev());
    h('play', () => { remoteAudio.play(); A.on ? (A.paused = false, autoBar()) : null; }); h('pause', () => { remoteAudio.play(); if (A.on) { A.paused = !A.paused; autoBar(); } });
    h('seekto', null);
  }
  hud('🎧 Remote page turning on');
}
function remoteOff() {
  if (remoteAudio) { remoteAudio.pause(); }
  if (R.remote) { R.remote = false; if (P.book) P.media(); else if ('mediaSession' in navigator) navigator.mediaSession.metadata = null; }
}
const _closeReader = closeReader;
window.closeReader = function (silent) { remoteOff(); return _closeReader(silent); };
audio.addEventListener('play', () => { if (R.remote) { remoteOff(); } });

function buttonsSheet() {
  sheet(`<h3>Turn pages with buttons</h3>
    <div class="list">
      <button id="btRemote">${R.remote ? '⏹ Stop remote mode' : '🎧 Remote mode: headphones, Bluetooth remote, smartwatch'}</button>
      <button id="btVol">🔊 Use the phone's volume keys (one-time setup)</button>
    </div>
    <label class="row small" style="margin-top:10px"><input type="checkbox" id="btRev" style="width:auto" ${S.settings.volReverse ? 'checked' : ''}> Swap volume keys (volume up = next page)</label>
    <div class="card" style="margin-top:12px;text-align:center"><div class="small muted">Key tester: press any button or key</div><div id="keyTest" style="font-size:20px;font-weight:700;margin-top:6px">${esc(lastKey || '…')}</div></div>
    <p class="small muted">Works right away: Bluetooth keyboards and page-turner remotes (arrow, Page Up/Down, Space or Enter keys), and media buttons on headphones once remote mode is on.</p>`, s => {
    $('#btRemote', s).onclick = () => { R.remote ? remoteOff() : remoteOn(); buttonsSheet(); };
    $('#btVol', s).onclick = volumeGuide;
    $('#btRev', s).onchange = e => setSetting('volReverse', e.target.checked);
  });
}
function volumeGuide() {
  sheet(`<h3>Volume keys → page turns</h3>
    <p class="small muted" style="margin-top:0">Android keeps the volume keys for itself in browsers and web apps. A free, open-source helper app called <b>Key Mapper</b> can turn them into page-turn keys, only while Pustak is open.</p>
    <ol class="small" style="padding-left:18px;line-height:1.6">
      <li>Install <b>Key Mapper</b> (by sds100) from the Play Store or F-Droid.</li>
      <li>Open it and switch on its <b>accessibility service</b> when asked.</li>
      <li>Tap <b>＋ New key map</b> → <b>Record trigger</b> → press <b>Volume Down</b>.</li>
      <li>Action: <b>Input key event</b> → <b>KEYCODE_DPAD_RIGHT</b> (this is "next page").</li>
      <li>Constraint: <b>App in foreground</b> → choose <b>Pustak</b> (or Chrome, if you didn't install the app). Volume keys then still work normally everywhere else.</li>
      <li>Repeat for <b>Volume Up</b> → <b>KEYCODE_DPAD_LEFT</b> (previous page).</li>
    </ol>
    <p class="small muted">Check it with the key tester on the previous screen: it should show <b>ArrowRight</b> when you press volume down.</p>
    <button class="btn" id="vgBack">← Back</button>`, s => { $('#vgBack', s).onclick = buttonsSheet; });
}

/* ---------- linked books (Kindle, Audible, other apps) ---------- */
const LINK_SRC = {
  kindle: { name: 'Kindle', badge: 'KINDLE', url: 'https://read.amazon.in/kindle-library' },
  audible: { name: 'Audible', badge: '🎧 AUDIBLE', url: 'https://www.audible.in/library/titles' },
  play: { name: 'Google Play Books', badge: 'PLAY', url: 'https://play.google.com/books' },
  other: { name: 'Other app', badge: 'LINK', url: '' }
};
function refreshLinks() {
  LIB.books = LIB.books.filter(b => b.type !== 'link');
  for (const [id, l] of Object.entries(S.links)) if (!l.deleted) LIB.books.push({ id, type: 'link', src: l.src, url: l.url, title: l.title, author: l.author, files: [{ id, name: '' }], local: false, size: 0, mod: new Date(l.created).toISOString(), path: LINK_SRC[l.src].name, audio: l.src === 'audible' });
}
function linkSheet(l = {}) {
  const id = l.id;
  sheet(`<h3>${id ? 'Edit' : 'Add'} a book from another app</h3>
    <p class="small muted" style="margin-top:0">For books you own in Kindle, Audible or another app. They show in your library with a cover, progress, highlights and AI tools, and open in their own app when you tap them.</p>
    <label class="f">App</label><div class="opt">${Object.entries(LINK_SRC).map(([k, v]) => `<button class="chip ${(l.src || 'kindle') === k ? 'on' : ''}" data-src="${k}">${v.name}</button>`).join('')}</div>
    <label class="f">Title</label><input id="lkT" value="${esc(l.title || '')}">
    <label class="f">Author</label><input id="lkA" value="${esc(l.author || '')}">
    <label class="f">Link <span class="muted">(optional: paste the book's share link; otherwise opens your library in that app)</span></label><input id="lkU" value="${esc(l.url || '')}" placeholder="https://…">
    <div class="row" style="margin-top:14px"><button class="btn pri grow" id="lkSave">${id ? 'Save' : 'Add to library'}</button>${id ? '<button class="btn" id="lkDel">🗑 Remove</button>' : ''}</div>`, s => {
    let src = l.src || 'kindle';
    $$('[data-src]', s).forEach(b => b.onclick = () => { src = b.dataset.src; $$('[data-src]', s).forEach(x => x.classList.toggle('on', x === b)); });
    $('#lkSave', s).onclick = () => {
      const t = $('#lkT', s).value.trim(); if (!t) return toast('Add a title');
      const nid = id || 'link:' + uid();
      S.links[nid] = Object.assign({}, S.links[nid] || { created: Date.now() }, { src, title: t, author: $('#lkA', s).value.trim(), url: $('#lkU', s).value.trim(), at: Date.now() });
      S.highlights.forEach(h => { if (h.bookId === 'kindle:' + normT(t)) h.bookId = nid; });
      saveState(); refreshLinks(); renderAll(); closeSheet(); toast(id ? 'Saved' : 'Added. Long-press it → Cover Studio to give it a cover');
    };
    const d = $('#lkDel', s); if (d) d.onclick = () => { S.links[id].deleted = true; S.links[id].at = Date.now(); saveState(); refreshLinks(); renderAll(); closeSheet(); };
  });
}
function openLink(b) {
  const url = b.url || LINK_SRC[b.src].url;
  if (!url) return linkSheet(Object.assign({ id: b.id }, S.links[b.id]));
  R.linkOpen = { id: b.id, t: Date.now() };
  const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.click();
}
// when you come back from Kindle/Audible, offer a quick progress update
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !R.linkOpen || Date.now() - R.linkOpen.t < 20000) return;
  const b = bookById(R.linkOpen.id); R.linkOpen = null; if (b) progressSheet(b);
});
function progressSheet(b) {
  const p = prog(b.id) || {}; const v = Math.round((p.pct || 0) * 100);
  sheet(`<h3>How far are you in ${esc(meta(b).title)}?</h3>
    <div style="text-align:center;font-size:34px;font-weight:800" id="pgV">${v}%</div><input type="range" id="pgR" min="0" max="100" value="${v}">
    <div class="row" style="margin-top:12px"><button class="btn pri grow" id="pgS">Save</button><button class="btn" id="pgF">✓ Finished</button></div>`, s => {
    $('#pgR', s).oninput = e => $('#pgV', s).textContent = e.target.value + '%';
    const save = (pct, fin) => { S.progress[b.id] = Object.assign({}, p, { type: 'link', pct, finished: fin, finishedAt: fin ? p.finishedAt || Date.now() : 0, updated: Date.now(), chapter: LINK_SRC[b.src].name }); saveState(); closeSheet(); renderAll(); };
    $('#pgS', s).onclick = () => save(+$('#pgR', s).value / 100, false); $('#pgF', s).onclick = () => save(1, true);
  });
}
// Kindle clippings for books that aren't in the library yet become linked Kindle books
function linkKindleOrphans() {
  const orphans = {};
  for (const h of S.highlights) if (String(h.bookId).startsWith('kindle:')) orphans[h.bookId] = h;
  let n = 0;
  for (const [key, h] of Object.entries(orphans)) {
    const id = 'link:' + uid(); S.links[id] = { src: 'kindle', title: h.title, author: h.author || '', url: '', created: Date.now(), at: Date.now() };
    S.highlights.forEach(x => { if (x.bookId === key) x.bookId = id; }); n++;
  }
  if (n) { saveState(); refreshLinks(); renderAll(); }
  return n;
}
const _importClippings = importClippings;
window.importClippings = async function (file) { await _importClippings(file); const n = linkKindleOrphans(); if (n) setTimeout(() => toast(`Added ${n} Kindle book${n > 1 ? 's' : ''} to your library (they open in Kindle)`, { ms: 5000 }), 5200); };

// hooks into the rest of the app
const _openBook = openBook;
window.openBook = async function (b) { if (b && b.type === 'link') return openLink(b); return _openBook(b); };
const _renderAll = renderAll;
window.renderAll = function () { refreshLinks(); return _renderAll(); };
const _bookSheet = bookSheet;
window.bookSheet = function (b) {
  _bookSheet(b); if (!b || b.type !== 'link') return;
  const s = $('#sheet'); const open = $('#bOpen', s); if (open) open.textContent = `↗ Open in ${LINK_SRC[b.src].name}`;
  ['#bOff', '#bReset'].forEach(q => { const x = $(q, s); if (x) x.remove(); });
  $('.list', s).insertAdjacentHTML('beforeend', '<button id="bProg">📈 Update progress</button><button id="bLink">✎ Edit app / link</button>');
  $('#bProg', s).onclick = () => progressSheet(b); $('#bLink', s).onclick = () => linkSheet(Object.assign({ id: b.id }, S.links[b.id]));
};
const _addBooksSheet = addBooksSheet;
window.addBooksSheet = function () {
  _addBooksSheet(); const l = $('#sheet .list');
  if (l) { l.insertAdjacentHTML('beforeend', '<button id="aLink">🔗 Add a Kindle / Audible book <span class="small muted">&nbsp;opens in its own app</span></button>'); $('#aLink').onclick = () => linkSheet(); }
};
$('#btnAdd').onclick = () => addBooksSheet();

refreshLinks();
