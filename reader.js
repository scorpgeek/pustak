/* Pustak — ebook reader (EPUB via epub.js, PDF via pdf.js), highlights, TTS */
'use strict';
pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';

const FONTS = {
  publisher: '', serif: 'Georgia, "Noto Serif", "Times New Roman", serif', sans: 'system-ui, Roboto, "Segoe UI", sans-serif',
  palatino: '"Palatino Linotype", Palatino, "Book Antiqua", serif', mono: 'ui-monospace, Menlo, Consolas, monospace', hindi: '"Noto Sans Devanagari", "Mangal", sans-serif'
};
const THEMES = { light: ['#ffffff', '#1b1b1b'], sepia: ['#f4ecd8', '#5b4636'], green: ['#cfe8cf', '#1d321d'], dark: ['#1e1e22', '#d6d3dc'], black: ['#000000', '#b9b9b9'] };
const HL_COLORS = { yellow: '#ffd54a', green: '#7be08b', blue: '#6fb8ff', pink: '#ff8ac2' };

const R = window.R = {
  b: null, kind: null, book: null, rend: null, pdf: null, pages: [], page: 1, loc: null, chapter: '', pct: 0, wake: null, autoT: null, obs: null,
  goTo(m) {
    if (this.kind === 'epub') this.rend.display(m.cfi);
    else this.pdfGo(m.page || 1);
  }
};
const rv = $('#rView');

async function openReader(b, opts = {}) {
  if (R.b) closeReader(true);
  R.b = b; R.kind = b.type; R.alongside = !!opts.alongside;
  const el = $('#reader'); el.classList.remove('hide'); el.classList.add('ui-off');
  history.pushState({ o: 'reader' }, '');
  $('#loader').classList.remove('hide'); $('#rTitle').textContent = meta(b).title;
  applyTheme();
  try {
    if (b.type === 'pdf') await openPdf(b); else await openEpub(b, opts);
  } catch (e) {
    console.error(e); $('#loader').innerHTML = `<div style="text-align:center;padding:20px">Could not open this book.<br><small>${esc(e.message)}</small><br><br><button class="btn" onclick="closeReader()">Close</button></div>`;
    return;
  }
  $('#loader').classList.add('hide');
  $('#rClock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  try { if ('wakeLock' in navigator) R.wake = await navigator.wakeLock.request('screen'); } catch { }
  battery();
  setAutoTurn();
}
function closeReader(silent) {
  saveReaderProgress(); ttsStop(); autoStop();
  try { if (R.rend) R.rend.destroy(); if (R.book) R.book.destroy(); } catch { }
  try { if (R.pdf) R.pdf.destroy(); } catch { }
  if (R.obs) R.obs.disconnect();
  if (R.wake) { R.wake.release().catch(() => { }); R.wake = null; }
  R.b = null; R.rend = null; R.book = null; R.pdf = null; R.pages = [];
  rv.className = ''; rv.innerHTML = '<div id="rEpub"></div>'; rv.onscroll = null;
  $('#reader').classList.add('hide'); $('#selPop').classList.add('hide');
  if (!silent) renderAll();
}
document.addEventListener('visibilitychange', async () => { if (!document.hidden && R.b && !R.wake && 'wakeLock' in navigator) try { R.wake = await navigator.wakeLock.request('screen'); } catch { } else if (document.hidden) R.wake = null; });
async function battery() {
  try { const bt = await navigator.getBattery(); const f = () => { $('#rClock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ` · ${Math.round(bt.level * 100)}%`; }; f(); bt.onlevelchange = f; } catch { }
}
function toggleUI(force) { const el = $('#reader'); const off = force !== undefined ? !force : !el.classList.contains('ui-off'); el.classList.toggle('ui-off', off); if (off) $('#selPop').classList.add('hide'); }
function saveReaderProgress() {
  if (!R.b) return;
  const p = S.progress[R.b.id] || {};
  if (R.kind === 'epub' && R.loc) Object.assign(p, { type: 'epub', cfi: R.loc.start.cfi, pct: R.pct, chapter: R.chapter, updated: Date.now() });
  else if (R.kind === 'pdf' && R.pdf) Object.assign(p, { type: 'pdf', page: R.page, pct: R.pct, chapter: `Page ${R.page} of ${R.pdf.numPages}`, updated: Date.now() });
  else return;
  if (R.pct > 0.995) { if (!p.finished) p.finishedAt = Date.now(); p.finished = true; }
  S.progress[R.b.id] = p; saveState();
}
let saveT;
function queueSave() { clearTimeout(saveT); saveT = setTimeout(saveReaderProgress, 1500); }

/* ---------- EPUB ---------- */
function epubFlow() { return S.settings.flow === 'scroll' ? 'scrolled-doc' : 'paginated'; }
async function openEpub(b, opts) {
  rv.className = ''; rv.innerHTML = '<div id="rEpub"></div>';
  const buf = await fileBuffer(b.files[0]);
  R.book = ePub(buf);
  await R.book.ready;
  await renderEpub((prog(b.id) || {}).cfi, opts);
  R.book.loaded.metadata.then(m => {
    if (!S.meta[b.id] && m && m.title) { S.meta[b.id] = { title: m.title, author: m.creator || b.author, at: 1 }; $('#rTitle').textContent = m.title; saveState(false); }
  });
  if (!COVERS[b.id]) epubCover(b, R.book).then(d => setCover(b.id, d)).catch(() => { });
  // locations for accurate % (cached)
  const cached = await IDB.get('loc:' + b.id);
  if (cached) { R.book.locations.load(cached); updInfo(); }
  else setTimeout(() => R.book && R.book.locations.generate(1200).then(() => { if (!R.book) return; IDB.set('loc:' + b.id, R.book.locations.save()); updInfo(); }), 800);
}
async function renderEpub(at) {
  const st = S.settings;
  const host = $('#rEpub'); host.innerHTML = '';
  const m = [14, 28, 48, 80][st.margin] ?? 28;
  host.style.padding = `0 ${innerWidth > 900 ? m * 2 : m}px`;
  R.rend = R.book.renderTo(host, { width: '100%', height: '100%', flow: epubFlow(), spread: st.spread ? 'auto' : 'none', minSpreadWidth: 900, allowScriptedContent: false, manager: st.flow === 'scroll' ? 'continuous' : 'default' });
  styleEpub();
  R.rend.on('relocated', loc => { R.loc = loc; updInfo(); moonReloc(); queueSave(); if (R.tts && R.tts.on && R.tts.turning) { R.tts.turning = false; setTimeout(ttsReadPage, 350); } });
  R.rend.on('selected', (cfi, contents) => onSelectEpub(cfi, contents));
  R.rend.on('markClicked', (cfi, data) => { const h = S.highlights.find(x => x.id === data.id); if (h) hlSheet(h); });
  R.rend.hooks.content.register(contents => bindContentEvents(contents));
  R.rend.on('keyup', keyNav);
  await R.rend.display(at || undefined);
  for (const h of S.highlights.filter(h => h.bookId === R.b.id && h.cfi)) addMark(h);
  const bk = R.book; bk.loaded.navigation.then(nav => { if (R.book !== bk) return; R.toc = nav.toc; updInfo(); }).catch(() => { });
}
function addMark(h) { try { R.rend.annotations.highlight(h.cfi, { id: h.id }, null, 'hl', { fill: HL_COLORS[h.color] || HL_COLORS.yellow, 'fill-opacity': '0.35', 'mix-blend-mode': 'multiply' }); } catch (e) { console.warn(e); } }
function keyNav(e) {
  if (!R.b) return;
  const k = e.key;
  if (R.kind === 'epub') { if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') pageNext(); if (k === 'ArrowLeft' || k === 'PageUp') pagePrev(); }
  else { if (k === 'ArrowRight' || k === 'PageDown') R.pdfGo(R.page + 1); if (k === 'ArrowLeft' || k === 'PageUp') R.pdfGo(R.page - 1); }
  if (k === 'Escape') history.back();
}
addEventListener('keyup', e => { if (R.b && !(e.target.closest && e.target.closest('input,textarea'))) keyNav(e); });
function tocLabel(href) {
  if (!R.toc) return '';
  const base = href.split('#')[0]; let best = '';
  const walk = items => { for (const t of items) { if (t.href && t.href.split('#')[0].endsWith(base.split('/').pop())) best = best || t.label.trim(); if (t.subitems) walk(t.subitems); } };
  walk(R.toc); return best;
}
/* ---------- PDF ---------- */
async function openPdf(b) {
  rv.className = 'pdf'; rv.innerHTML = '';
  let src;
  if (b.local) src = { data: await LOCAL[b.files[0].id].arrayBuffer() };
  else if (swReady()) { if (!tokenOK() && !OFF.has(b.files[0].id)) await signIn(''); postToken(); src = { url: './stream/' + b.files[0].id, rangeChunkSize: 262144 }; }
  else src = { data: await fileBuffer(b.files[0]) };
  R.pdf = await pdfjsLib.getDocument(src).promise;
  const p1 = await R.pdf.getPage(1); R.vp1 = p1.getViewport({ scale: 1 });
  layoutPdf();
  const pr = prog(b.id) || {};
  R.pdfGo(pr.page || 1, true);
  rv.onscroll = () => { pdfCurPage(); };
  rv.onclick = pdfTap;
  if (!COVERS[b.id]) pdfRenderThumb().catch(() => { });
}
async function pdfRenderThumb() {
  const page = await R.pdf.getPage(1); const vp = page.getViewport({ scale: 1 }); const s = 360 / Math.max(vp.width, vp.height);
  const v2 = page.getViewport({ scale: s }); const c = document.createElement('canvas'); c.width = v2.width; c.height = v2.height;
  await page.render({ canvasContext: c.getContext('2d'), viewport: v2 }).promise; await setCover(R.b.id, c.toDataURL('image/jpeg', .8));
}
function pdfScale() { const W = Math.min(rv.clientWidth - 16, 1100); return W / R.vp1.width * S.settings.pdfZoom; }
function layoutPdf() {
  const keep = R.page || 1;
  rv.innerHTML = ''; R.pages = [];
  if (R.obs) R.obs.disconnect();
  const sc = pdfScale(); const w = R.vp1.width * sc, h = R.vp1.height * sc;
  R.obs = new IntersectionObserver(ents => ents.forEach(en => { const n = +en.target.dataset.n; if (en.isIntersecting) renderPdfPage(n); }), { root: rv, rootMargin: '150% 0px' });
  for (let n = 1; n <= R.pdf.numPages; n++) {
    const d = document.createElement('div'); d.className = 'pdfpage'; d.dataset.n = n; d.style.width = w + 'px'; d.style.height = h + 'px';
    d.innerHTML = `<span class="pn">${n}</span>`;
    rv.appendChild(d); R.pages[n] = { el: d, rendered: false }; R.obs.observe(d);
  }
  if (S.settings.pdfZoom > 1) rv.scrollLeft = (rv.scrollWidth - rv.clientWidth) / 2;
  R.page = keep;
}
async function renderPdfPage(n) {
  const pg = R.pages[n]; if (!pg || pg.rendered || pg.busy) return; pg.busy = true;
  try {
    const page = await R.pdf.getPage(n);
    const sc = pdfScale(); const vp = page.getViewport({ scale: sc });
    const dpr = Math.min(devicePixelRatio || 1, 2.5);
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width * dpr); c.height = Math.floor(vp.height * dpr);
    pg.el.style.width = vp.width + 'px'; pg.el.style.height = vp.height + 'px';
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
    if (!R.pages[n] || R.pages[n] !== pg) return;
    pg.el.querySelectorAll('canvas,.textLayer').forEach(x => x.remove());
    pg.el.prepend(c);
    const tl = document.createElement('div'); tl.className = 'textLayer'; tl.style.setProperty('--scale-factor', sc); pg.el.appendChild(tl);
    const tc = await page.getTextContent();
    pdfjsLib.renderTextLayer({ textContentSource: tc, container: tl, viewport: vp, textDivs: [] });
    pg.rendered = true;
    // free memory of far pages
    for (const k in R.pages) { const o = R.pages[k]; if (o && o.rendered && Math.abs(k - n) > 8) { o.el.querySelectorAll('canvas,.textLayer').forEach(x => x.remove()); o.rendered = false; } }
  } catch (e) { console.warn('pdf page', n, e); }
  pg.busy = false;
}
R.pdfGo = function (n, instant) {
  n = Math.max(1, Math.min(R.pdf.numPages, n)); const pg = R.pages[n]; if (!pg) return;
  rv.scrollTo({ top: pg.el.offsetTop - 8, behavior: instant ? 'auto' : 'smooth' }); R.page = n; pdfInfo();
};
function pdfCurPage() {
  const mid = rv.scrollTop + rv.clientHeight * 0.35;
  let lo = 1, hi = R.pdf.numPages;
  while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (R.pages[m].el.offsetTop <= mid) lo = m; else hi = m - 1; }
  if (lo !== R.page) { R.page = lo; queueSave(); }
  pdfInfo();
}
addEventListener('resize', () => {
  clearTimeout(R._rs); R._rs = setTimeout(() => { if (R.kind === 'pdf' && R.pdf) { const p = R.page; layoutPdf(); R.pdfGo(p, true); } }, 300);
});

/* ---------- reader controls ---------- */
$('#rClose').onclick = () => history.back();
const rs = $('#rSlider');
rs.addEventListener('input', () => { rs._drag = true; rs.style.setProperty('--p', rs.value / 10 + '%'); $('#rSliderL').textContent = R.kind === 'pdf' ? Math.max(1, Math.round(rs.value / 1000 * (R.pdf.numPages - 1)) + 1) : Math.round(rs.value / 10) + '%'; });
rs.addEventListener('change', () => {
  rs._drag = false; const f = rs.value / 1000;
  if (R.kind === 'pdf') R.pdfGo(Math.round(f * (R.pdf.numPages - 1)) + 1, true);
  else if (R.book.locations.length()) R.rend.display(R.book.locations.cfiFromPercentage(f));
  else { const items = R.book.spine.spineItems; R.rend.display(items[Math.min(items.length - 1, Math.floor(f * items.length))].href); }
});
$('#rToc').onclick = async () => {
  if (R.kind === 'pdf') {
    const out = await R.pdf.getOutline().catch(() => null);
    const items = [];
    const walk = async (arr, lvl) => { for (const o of arr || []) { let page = null; try { const dest = typeof o.dest === 'string' ? await R.pdf.getDestination(o.dest) : o.dest; if (dest) page = (await R.pdf.getPageIndex(dest[0])) + 1; } catch { } items.push({ label: o.title, page, lvl }); if (o.items && lvl < 2) await walk(o.items, lvl + 1); } };
    await walk(out, 0);
    sheet(`<h3>Contents</h3>${items.length ? '' : '<p class="muted small">This PDF has no outline. Jump to a page:</p>'}<div class="row"><input id="pgN" type="number" min="1" max="${R.pdf.numPages}" placeholder="Page (1-${R.pdf.numPages})"><button class="btn pri" id="pgGo">Go</button></div>
      <div class="list">${items.map((t, i) => `<button data-i="${i}" style="padding-left:${4 + t.lvl * 16}px"><span class="grow">${esc(t.label)}</span><span class="small muted">${t.page || ''}</span></button>`).join('')}</div>`, s => {
      $('#pgGo', s).onclick = () => { R.pdfGo(+$('#pgN', s).value || 1, true); closeSheet(); };
      $$('[data-i]', s).forEach(x => x.onclick = () => { const t = items[+x.dataset.i]; if (t.page) R.pdfGo(t.page, true); closeSheet(); });
    });
    return;
  }
  const flat = []; const walk = (arr, lvl) => (arr || []).forEach(t => { flat.push({ label: t.label.trim(), href: t.href, lvl }); walk(t.subitems, lvl + 1); });
  walk(R.toc, 0);
  sheet(`<h3>Contents</h3><div class="list">${flat.map((t, i) => `<button data-i="${i}" class="${t.label === R.chapter ? 'li cur' : ''}" style="padding-left:${4 + t.lvl * 16}px">${esc(t.label)}</button>`).join('')}</div>`, s => {
    $$('[data-i]', s).forEach(x => x.onclick = () => { R.rend.display(flat[+x.dataset.i].href); closeSheet(); toggleUI(false); });
    const c = $('.cur', s); if (c) c.scrollIntoView({ block: 'center' });
  });
};
$('#rStyle').onclick = () => styleSheet();
$('#rNotes').onclick = () => notesSheet();
function notesSheet() {
  const b = R.b; const hls = S.highlights.filter(h => h.bookId === b.id);
  sheet(`<h3>Notes & highlights</h3><div class="row"><button class="btn sm" id="nBm">🔖 Bookmarks (${(S.bookmarks[b.id] || []).length})</button></div><div style="margin-top:12px">${hls.length ? hls.map(h => hlCard(h, true)).join('') : '<p class="muted">Select text in the book to highlight it.</p>'}</div>`, s => {
    $('#nBm', s).onclick = () => bookmarksSheet(b); bindHlCards(s, true);
  });
}
/* ---------- search ---------- */
$('#rSearch').onclick = () => {
  sheet(`<h3>Search in book</h3><div class="row"><input id="sq" placeholder="Word or phrase" autofocus><button class="btn pri" id="sgo">Search</button></div><div class="list" id="sres"></div>`, s => {
    const run = async () => {
      const q = $('#sq', s).value.trim(); if (q.length < 2) return;
      const out = $('#sres', s); out.innerHTML = '<div class="li"><span class="spin"></span> Searching…</div>';
      const res = [];
      if (R.kind === 'epub') {
        for (const item of R.book.spine.spineItems) {
          try { await item.load(R.book.load.bind(R.book)); (item.find(q) || []).forEach(r => res.push({ cfi: r.cfi, ex: r.excerpt })); item.unload(); } catch { }
          if (res.length > 150) break;
        }
      } else {
        const ql = q.toLowerCase();
        for (let n = 1; n <= R.pdf.numPages && res.length < 150; n++) {
          const tc = await (await R.pdf.getPage(n)).getTextContent(); const tx = tc.items.map(i => i.str).join(' ');
          let i = tx.toLowerCase().indexOf(ql); while (i >= 0 && res.length < 150) { res.push({ page: n, ex: tx.slice(Math.max(0, i - 60), i + q.length + 60) }); i = tx.toLowerCase().indexOf(ql, i + 1); }
          if (n % 20 === 0) out.innerHTML = `<div class="li"><span class="spin"></span> Page ${n}/${R.pdf.numPages}…</div>`;
        }
      }
      out.innerHTML = res.length ? `<div class="small muted" style="padding:8px 4px">${res.length} results</div>` + res.map((r, i) => `<button data-i="${i}"><span class="grow small">${esc(r.ex).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), m => `<b style="color:var(--ac)">${m}</b>`)}${r.page ? ` <span class="muted">· p${r.page}</span>` : ''}</span></button>`).join('') : '<div class="li muted">No matches</div>';
      $$('[data-i]', out).forEach(x => x.onclick = () => { const r = res[+x.dataset.i]; closeSheet(); if (r.cfi) R.rend.display(r.cfi); else R.pdfGo(r.page, true); });
    };
    $('#sgo', s).onclick = run; $('#sq', s).onkeydown = e => { if (e.key === 'Enter') run(); };
  });
};

/* ---------- selection popup ---------- */
let SEL = null;
function onSelectEpub(cfi, contents) {
  const win = contents.window; const sel = win.getSelection(); const text = String(sel).trim(); if (!text) return;
  const r = sel.getRangeAt(0).getBoundingClientRect(); const fr = win.frameElement.getBoundingClientRect();
  SEL = { text, cfi, chapter: R.chapter, pct: R.pct, ctx: contextOf(sel.anchorNode, text.split(/\s+/)[0]), clear: () => { try { sel.removeAllRanges(); } catch { } } };
  showSelPop(fr.left + r.left + r.width / 2, fr.top + r.top, fr.top + r.bottom);
}
document.addEventListener('selectionchange', () => {
  if (R.kind !== 'pdf' || !R.b) return;
  clearTimeout(R._selT);
  R._selT = setTimeout(() => {
    const sel = getSelection(); const text = String(sel).replace(/\s+/g, ' ').trim();
    if (!text || !rv.contains(sel.anchorNode)) return;
    const r = sel.getRangeAt(0).getBoundingClientRect();
    SEL = { text, page: R.page, chapter: `Page ${R.page}`, pct: R.pct, ctx: contextOf(sel.anchorNode, text.split(/\s+/)[0]), clear: () => sel.removeAllRanges() };
    showSelPop(r.left + r.width / 2, r.top, r.bottom);
  }, 450);
});
function showSelPop(x, top, bottom) {
  const p = $('#selPop'); const s = SEL;
  const short = s.text.length <= 40 && s.text.split(/\s+/).length <= 3;
  p.innerHTML = `${short ? '<div id="selDef"><span class="spin" style="width:14px;height:14px;border-width:2px"></span> <span class="small muted">Looking up…</span></div>' : ''}
    <div class="selBtns">${Object.entries(HL_COLORS).map(([k, c]) => `<button data-hl="${k}" title="Highlight"><b style="width:20px;height:20px;border-radius:50%;background:${c};display:block"></b></button>`).join('')}
    <button data-a="note"><b>✎</b>Note</button><button data-a="card"><b>📸</b>Post</button><button data-a="explain"><b>✨</b>Explain</button>${short ? '' : '<button data-a="define"><b>📖</b>Define</button>'}<button data-a="copy"><b>⧉</b>Copy</button></div>`;
  p.classList.remove('hide');
  const place = () => {
    const w = p.offsetWidth, h = p.offsetHeight;
    const left = Math.max(6, Math.min(innerWidth - w - 6, x - w / 2));
    let y = top - h - 10; if (y < 50) y = bottom + 10; if (y + h > innerHeight - 6) y = Math.max(6, innerHeight - h - 6);
    p.style.left = left + 'px'; p.style.top = y + 'px';
  };
  place();
  $$('[data-hl]', p).forEach(b => b.onclick = () => { saveHl(b.dataset.hl); });
  $$('[data-a]', p).forEach(b => b.onclick = () => selAction(b.dataset.a));
  if (!short) return;
  DICT.lookup(s.text).then(res => {
    const d = $('#selDef'); if (!d || SEL !== s) return;
    if (!res) { d.innerHTML = `<div class="row"><span class="grow small muted">No dictionary entry for “${esc(s.text.slice(0, 30))}”</span><button class="btn sm" id="sdMore">More</button></div>`; }
    else {
      saveWord(res, s.ctx);
      d.innerHTML = `<div class="row"><b class="grow" style="font-size:17px">${esc(res.base)}</b><button class="ibtn" id="sdSay" style="width:34px;height:34px;font-size:16px">🔊</button><button class="btn sm" id="sdMore">More ›</button></div>
        <div class="dict">${sensesHTML(res.senses, 2)}</div>`;
      $('#sdSay').onclick = () => speak(res.base);
    }
    $('#sdMore').onclick = () => { p.classList.add('hide'); defineWord(s.text, s.ctx); };
    place();
  }).catch(() => { const d = $('#selDef'); if (d) d.innerHTML = '<span class="small muted">Dictionary not available offline yet. Open once while online.</span>'; place(); });
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('#selPop')) setTimeout(() => { if (!R.b || R.kind !== 'pdf' || !String(getSelection()).trim()) $('#selPop').classList.add('hide'); }, 10); });
// tapping inside the book page (epub iframe) also closes the popup
function hideSelSoon() { setTimeout(() => { const c = R.rend && R.rend.getContents()[0]; if (!c || !String(c.window.getSelection()).trim()) $('#selPop').classList.add('hide'); }, 250); }
function saveHl(color, note = '') {
  if (!SEL) return null; const m = meta(R.b);
  const h = { id: uid(), bookId: R.b.id, title: m.title, author: m.author, text: SEL.text, cfi: SEL.cfi || null, page: SEL.page || null, chapter: SEL.chapter || '', pct: SEL.pct, color, note, created: Date.now(), at: Date.now() };
  S.highlights.unshift(h); saveState();
  if (h.cfi) addMark(h);
  SEL.clear(); $('#selPop').classList.add('hide'); toast('Highlighted'); return h;
}
async function selAction(a) {
  const s = SEL; $('#selPop').classList.add('hide'); if (!s) return;
  if (a === 'copy') { navigator.clipboard.writeText(s.text).then(() => toast('Copied')); s.clear(); return; }
  if (a === 'note') {
    sheet(`<h3>Add note</h3><div class="hl"><q>${esc(s.text.slice(0, 400))}</q></div><textarea id="hn" placeholder="Your thought…"></textarea><div class="row" style="margin-top:12px"><button class="btn pri" id="hns">Save</button></div>`, sh => {
      $('#hns', sh).onclick = () => { SEL = s; saveHl('yellow', $('#hn', sh).value.trim()); closeSheet(); };
    }); return;
  }
  if (a === 'card') { const m = meta(R.b); openCardMaker({ text: s.text, title: m.title, author: m.author, bookId: R.b.id }); s.clear(); return; }
  if (a === 'define') return defineWord(s.text, s.ctx);
  if (a === 'explain') return aiExplain(s.text);
}
/* ---------- read aloud (device text-to-speech) ---------- */
$('#rTts').onclick = () => {
  const ab = matchBook(R.b, 'audio');
  const voices = speechSynthesis.getVoices().filter(v => /^(en|hi)/i.test(v.lang));
  sheet(`<h3>Listen</h3>${ab ? `<button class="btn pri" id="tAud" style="width:100%;margin-bottom:12px">🎧 Play the audiobook (${pctOf(ab)}%)</button>` : ''}
    <p class="small muted" style="margin-top:0">Or read this book aloud with your device's voice, page by page.</p>
    <label class="f">Voice</label><select id="tV"><option value="">Default</option>${voices.map(v => `<option value="${esc(v.name)}" ${v.name === S.settings.ttsVoice ? 'selected' : ''}>${esc(v.name)} (${v.lang})</option>`).join('')}</select>
    <label class="f">Speed <span id="tRv">${S.settings.ttsRate}×</span></label><input type="range" id="tR" min="0.6" max="2.5" step="0.1" value="${S.settings.ttsRate}">
    <button class="btn pri" id="tGo" style="margin-top:14px;width:100%">▶ Start reading aloud</button>`, s => {
    if (ab) $('#tAud', s).onclick = () => { closeSheet(); P.load(ab, { autoplay: true }); };
    $('#tR', s).oninput = e => { $('#tRv', s).textContent = e.target.value + '×'; };
    $('#tGo', s).onclick = () => { setSetting('ttsVoice', $('#tV', s).value); setSetting('ttsRate', +$('#tR', s).value); closeSheet(); ttsStart(); };
  });
};
function ttsStart() { if (!P.book || !audio.paused) audio.pause(); R.tts = { on: true, paused: false }; $('#ttsBar').classList.remove('hide'); toggleUI(false); ttsReadPage(); }
function ttsStop() { if (R.tts) R.tts.on = false; speechSynthesis.cancel(); $('#ttsBar').classList.add('hide'); }
async function visibleText() {
  if (R.kind === 'pdf') { const tc = await (await R.pdf.getPage(R.page)).getTextContent(); return tc.items.map(i => i.str).join(' '); }
  try {
    const loc = R.rend.currentLocation(); const a = await R.book.getRange(loc.start.cfi); const b = await R.book.getRange(loc.end.cfi);
    const doc = a.startContainer.ownerDocument; const rg = doc.createRange(); rg.setStart(a.startContainer, a.startOffset); rg.setEnd(b.endContainer, b.endOffset);
    return rg.toString();
  } catch { const c = R.rend.getContents()[0]; return c ? c.document.body.innerText.slice(0, 3000) : ''; }
}
function ttsNextPage() {
  if (R.kind === 'pdf') { if (R.page >= R.pdf.numPages) return ttsStop(); R.pdfGo(R.page + 1, true); setTimeout(ttsReadPage, 400); }
  else { R.tts.turning = true; R.rend.next(); }
}
$('#ttsPlay').onclick = () => { if (!R.tts) return; if (R.tts.paused) { R.tts.paused = false; speechSynthesis.resume(); $('#ttsPlay').textContent = '⏸'; } else { R.tts.paused = true; speechSynthesis.pause(); $('#ttsPlay').textContent = '▶'; } };
$('#ttsStop').onclick = ttsStop;
$('#rAI').onclick = () => aiReaderMenu();

/* ---------- highlight cards (shared with Quotes tab) ---------- */
function hlCard(h, inBook) {
  return `<div class="hl" data-id="${h.id}" style="border-left-color:${HL_COLORS[h.color] || 'var(--ac)'}"><q>${esc(h.text)}</q>${h.note ? `<div class="note">✎ ${esc(h.note)}</div>` : ''}
    <div class="src">${inBook ? esc(h.chapter || '') : `— ${esc(h.author || '')}${h.author ? ', ' : ''}<i>${esc(h.title)}</i>${h.chapter ? ' · ' + esc(h.chapter) : ''}`} · ${new Date(h.created).toLocaleDateString()}</div>
    <div class="acts"><button class="btn sm" data-act="open">${inBook ? 'Go to' : 'Open'}</button><button class="btn sm" data-act="card">📸 Post</button><button class="btn sm" data-act="edit">✎ Note</button><button class="btn sm" data-act="copy">Copy</button><button class="btn sm" data-act="del">🗑</button></div></div>`;
}
function bindHlCards(root, inBook) {
  $$('.hl[data-id]', root).forEach(el => {
    const h = S.highlights.find(x => x.id === el.dataset.id); if (!h) return;
    $$('[data-act]', el).forEach(b => b.onclick = async () => {
      const a = b.dataset.act;
      if (a === 'open') { closeSheet(); if (!inBook) { const bk = bookById(h.bookId); if (!bk) return toast('Book not in library'); if (bk.type === 'link') return openBook(bk); await openReader(bk); } if (h.cfi) R.rend.display(h.cfi); else if (R.kind === 'pdf') R.pdfGo(h.page || 1, true); }
      if (a === 'card') openCardMaker(h);
      if (a === 'copy') navigator.clipboard.writeText(`"${h.text}" — ${h.author ? h.author + ', ' : ''}${h.title}`).then(() => toast('Copied'));
      if (a === 'edit') hlSheet(h);
      if (a === 'del') { if (!window.PUSTAK_DEMO && !confirm('Delete this highlight?')) return; S.highlights = S.highlights.filter(x => x.id !== h.id); S.deleted[h.id] = Date.now(); saveState(); if (R.rend && h.cfi) try { R.rend.annotations.remove(h.cfi, 'highlight'); } catch { } el.remove(); }
    });
  });
}
function hlSheet(h) {
  sheet(`<h3>Highlight</h3><div class="hl"><q>${esc(h.text)}</q></div><label class="f">Colour</label><div class="opt">${Object.entries(HL_COLORS).map(([k, c]) => `<button class="chip ${h.color === k ? 'on' : ''}" data-c="${k}"><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${c};vertical-align:-1px"></span> ${k}</button>`).join('')}</div>
    <label class="f">Note</label><textarea id="hlN">${esc(h.note || '')}</textarea>
    <div class="row" style="margin-top:12px"><button class="btn pri" id="hlS">Save</button><button class="btn" id="hlC">📸 Make post</button><button class="btn" id="hlD">🗑 Delete</button></div>`, s => {
    $$('[data-c]', s).forEach(b => b.onclick = () => { h.color = b.dataset.c; $$('[data-c]', s).forEach(x => x.classList.toggle('on', x === b)); });
    $('#hlS', s).onclick = () => { h.note = $('#hlN', s).value.trim(); h.at = Date.now(); saveState(); closeSheet(); if (R.rend && h.cfi) { try { R.rend.annotations.remove(h.cfi, 'highlight'); } catch { } addMark(h); } if (VIEW === 'highlights') renderHighlights(); };
    $('#hlC', s).onclick = () => openCardMaker(h);
    $('#hlD', s).onclick = () => { S.highlights = S.highlights.filter(x => x.id !== h.id); S.deleted[h.id] = Date.now(); saveState(); if (R.rend && h.cfi) try { R.rend.annotations.remove(h.cfi, 'highlight'); } catch { } closeSheet(); if (VIEW === 'highlights') renderHighlights(); };
  });
}
