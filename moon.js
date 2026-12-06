/* Pustak — Moon+ Reader-style reading controls:
   tap zones, edge-swipe brightness, pinch text size, day/night, custom colours & paper textures,
   blue-light filter, typography, page-turn animation, auto-scroll, time left, bookmark ribbon,
   chapter ticks, custom fonts, read-aloud sentence highlight, per-book reading stats */
'use strict';
Object.assign(S.settings, Object.assign({
  customBg: '#f6f1e7', customTx: '#2b2620', texture: 'none', warm: 0, indent: 'orig', paraSpace: 'orig', letter: 0, bold: false,
  anim: 'slide', gestures: true, autoSpeed: 4, dayTheme: 'light', nightTheme: 'black', wpm: 230, spp: 75,
  zones: ['prev', 'menu', 'next', 'prev', 'menu', 'next', 'prev', 'next', 'next']
}, S.settings));
THEMES.custom = null; // filled from settings

const ACTIONS = { prev: '◀ Back', next: 'Next ▶', menu: '☰ Menu', bookmark: '🔖 Mark', daynight: '☾ Night', tts: '🗣 Speak', toc: '≡ Contents', auto: '⇣ Auto', none: '—' };
const ZONE_PRESETS = {
  Standard: ['prev', 'menu', 'next', 'prev', 'menu', 'next', 'prev', 'next', 'next'],
  'One hand': ['next', 'menu', 'next', 'next', 'menu', 'next', 'next', 'next', 'next'],
  'Left hand': ['next', 'menu', 'prev', 'next', 'menu', 'prev', 'next', 'next', 'prev']
};

/* ---------- colours, textures, filters ---------- */
function themeColors() { const st = S.settings; return st.theme === 'custom' ? [st.customBg, st.customTx] : (THEMES[st.theme] || THEMES.light); }
function lum(hex) { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, c => c + c) : h, 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; }
function isDark() { return lum(themeColors()[0]) < 0.45; }
function textureCSS(dark) {
  const t = S.settings.texture; const c = dark ? '1' : '0';
  if (t === 'paper') return `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${c} 0 0 0 0 ${c} 0 0 0 0 ${c} 0 0 0 ${dark ? '.05' : '.075'} 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`;
  if (t === 'linen') { const a = dark ? 'rgba(255,255,255,.03)' : 'rgba(80,60,30,.045)'; return `repeating-linear-gradient(0deg,${a} 0 1px,transparent 1px 3px),repeating-linear-gradient(90deg,${a} 0 1px,transparent 1px 4px)`; }
  if (t === 'vignette') return dark ? 'radial-gradient(ellipse at center,transparent 55%,rgba(0,0,0,.35))' : 'radial-gradient(ellipse at center,transparent 55%,rgba(120,90,40,.16))';
  return 'none';
}
function applyTheme() {
  const st = S.settings; const el = $('#reader'); const [bg, tx] = themeColors(); const dark = isDark();
  el.className = el.className.replace(/\b(t-\w+|is-dark)\b/g, '').trim() + ' t-' + st.theme + (dark ? ' is-dark' : '');
  el.style.setProperty('--rbg', bg); el.style.setProperty('--rtx', tx);
  rv.style.backgroundImage = R.kind === 'pdf' ? '' : textureCSS(dark);
  rv.style.filter = '';
  $('#rDim').style.opacity = st.bright < 100 ? ((100 - st.bright) / 100 * 0.85).toFixed(3) : 0;
  $('#rWarm').style.opacity = (st.warm || 0) / 100;
  const dn = $('#rDN'); if (dn) dn.textContent = dark ? '☀' : '☾';
}
function dayNight() {
  const st = S.settings; const to = isDark() ? (st.dayTheme || 'light') : (st.nightTheme || 'black');
  setSetting('theme', to); applyTheme(); if (R.kind === 'epub' && R.rend) styleEpub();
  hud(isDark() ? '☾ Night' : '☀ Day');
}

/* ---------- typography ---------- */
function styleEpub() {
  const st = S.settings; const [bg, tx] = themeColors(); const dark = isDark();
  const font = String(st.font).startsWith('custom:') ? `"${st.font.slice(7)}", serif` : FONTS[st.font];
  const txt = Object.assign({ color: tx + ' !important', 'line-height': st.lh + ' !important' },
    font ? { 'font-family': font + ' !important' } : {}, st.letter ? { 'letter-spacing': st.letter + 'em !important' } : {}, st.bold ? { 'font-weight': '600 !important' } : {});
  const rules = {
    'html': { background: bg + ' !important' },
    'body': { 'background-color': bg + ' !important', 'background-image': textureCSS(dark) + ' !important', color: tx + ' !important', 'line-height': st.lh + ' !important', 'text-align': st.justify ? 'justify' : 'start', '-webkit-hyphens': 'auto', hyphens: 'auto' },
    'p, div, span, li, blockquote, h1, h2, h3, h4, h5, h6, td, em, i, b, strong': txt,
    'a, a:link': { color: dark ? '#8ab4ff !important' : '#1a56c4 !important' },
    'img, svg': { 'max-width': '100% !important', 'object-fit': 'contain' },
    '::selection': { background: '#ff990066' }
  };
  if (st.indent !== 'orig') rules['p'] = Object.assign({}, rules['p'], { 'text-indent': (st.indent === 'none' ? '0' : st.indent) + ' !important' });
  if (st.paraSpace !== 'orig') rules['p'] = Object.assign({}, rules['p'], { 'margin-top': '0 !important', 'margin-bottom': st.paraSpace + 'em !important' });
  if (dark) rules['img'] = { filter: 'brightness(.85)' };
  R.rend.themes.register('pustak', rules); R.rend.themes.select('pustak');
  R.rend.themes.fontSize(st.fs + '%');
}
R.fontCSS = '';
async function loadCustomFont() {
  const f = S.settings.font; R.fontCSS = '';
  if (!String(f).startsWith('custom:')) return;
  const data = await IDB.get('font:' + f.slice(7)).catch(() => null);
  if (!data) { S.settings.font = 'serif'; return; }
  R.fontCSS = `@font-face{font-family:"${f.slice(7)}";src:url(${data});}`;
  try { const ff = new FontFace(f.slice(7), `url(${data})`); await ff.load(); document.fonts.add(ff); } catch { }
}
function injectDocCSS(doc) {
  let st = doc.getElementById('pustak-extra');
  if (!st) { st = doc.createElement('style'); st.id = 'pustak-extra'; doc.head.appendChild(st); }
  st.textContent = R.fontCSS + '::highlight(tts){background:rgba(255,190,0,.45);color:inherit}';
}
const _openReader = openReader;
window.openReader = async function (b, o) { await loadCustomFont(); R._lastPct = null; R.locSteps = null; return _openReader(b, o); };
async function addFont() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.ttf,.otf,.woff,.woff2';
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return; if (f.size > 4e6) return toast('Font file is too big (max 4 MB)');
    const name = f.name.replace(/\.[^.]+$/, '').replace(/[^\w\- ]/g, '').slice(0, 30) || 'My font';
    const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
    await IDB.set('font:' + name, data); CFG.fonts = [...new Set([...(CFG.fonts || []), name])]; saveCfg();
    setSetting('font', 'custom:' + name); await loadCustomFont();
    if (R.rend) { R.rend.getContents().forEach(c => injectDocCSS(c.document)); styleEpub(); }
    toast('Font added: ' + name); styleSheet();
  };
  i.click();
}

/* ---------- page turning, tap zones, gestures ---------- */
function pageNext() { if (R.kind === 'pdf') rv.scrollBy({ top: rv.clientHeight * 0.9, behavior: 'smooth' }); else { R.dir = 1; R.rend.next(); } }
function pagePrev() { if (R.kind === 'pdf') rv.scrollBy({ top: -rv.clientHeight * 0.9, behavior: 'smooth' }); else { R.dir = -1; R.rend.prev(); } }
function doAction(a) {
  if (A.on && a === 'menu') { A.paused = !A.paused; hud(A.paused ? '⏸ Auto-scroll paused' : '▶ Auto-scroll'); autoBar(); return; }
  ({
    prev: () => { pagePrev(); toggleUI(false); }, next: () => { pageNext(); toggleUI(false); }, menu: () => toggleUI(),
    bookmark: toggleBookmark, daynight: dayNight, tts: () => (R.tts && R.tts.on ? ttsStop() : ttsStart()),
    toc: () => $('#rToc').click(), auto: () => (A.on ? autoStop() : autoStart()), none: () => { }
  }[a] || (() => { }))();
}
function zoneAt(x, y) { const c = Math.min(2, Math.floor(x / innerWidth * 3)), r = Math.min(2, Math.floor(y / innerHeight * 3)); return r * 3 + c; }
function tapAt(x, y) {
  if (S.settings.flow === 'scroll' && R.kind === 'epub') { const a = S.settings.zones[zoneAt(x, y)]; if (a === 'prev' || a === 'next') { toggleUI(); return; } }
  doAction(S.settings.zones[zoneAt(x, y)] || 'menu');
}
let hudT;
function hud(msg) { const h = $('#rHud'); h.textContent = msg; h.classList.remove('hide'); clearTimeout(hudT); hudT = setTimeout(() => h.classList.add('hide'), 900); }
// shared gesture tracker; ox/oy convert touch coordinates into screen coordinates
function gestures(target, ox, oy, opts = {}) {
  let g = null;
  target.addEventListener('touchstart', e => {
    const t = e.touches;
    if (t.length === 2 && opts.pinch && S.settings.gestures) { g = { mode: 'pinch', d0: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), fs0: S.settings.fs }; return; }
    const x = t[0].clientX + ox(), y = t[0].clientY + oy();
    g = { mode: '', sx: x, sy: y, st: Date.now(), b0: S.settings.bright, edge: S.settings.gestures && x < innerWidth * 0.12 };
  }, { passive: true });
  target.addEventListener('touchmove', e => {
    if (!g) return; const t = e.touches;
    if (g.mode === 'pinch' && t.length === 2) {
      const d = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
      g.fs = Math.max(60, Math.min(250, Math.round(g.fs0 * d / g.d0 / 5) * 5)); hud('Aa ' + g.fs + '%'); e.preventDefault(); return;
    }
    const x = t[0].clientX + ox(), y = t[0].clientY + oy(); const dx = x - g.sx, dy = y - g.sy;
    if (!g.mode && g.edge && Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.3) g.mode = 'bright';
    if (g.mode === 'bright') { S.settings.bright = Math.round(Math.max(20, Math.min(100, g.b0 - dy / 2.6))); applyTheme(); hud('☀ ' + S.settings.bright + '%'); e.preventDefault(); }
  }, { passive: false });
  target.addEventListener('touchend', e => {
    if (!g) return; const m = g.mode;
    if (m === 'pinch' && g.fs) { setSetting('fs', g.fs); if (R.rend) R.rend.themes.fontSize(g.fs + '%'); }
    else if (m === 'bright') setSetting('bright', S.settings.bright);
    else if (opts.swipe) {
      const c = e.changedTouches[0]; const dx = c.clientX + ox() - g.sx, dy = c.clientY + oy() - g.sy;
      if (Date.now() - g.st < 600 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && opts.swipe()) { dx < 0 ? pageNext() : pagePrev(); g.swiped = true; }
    }
    if (m || g.swiped) target._supT = Date.now(); g = null;
  });
}
function bindContentEvents(contents) {
  const doc = contents.document; const win = contents.window; injectDocCSS(doc);
  const fr = () => win.frameElement.getBoundingClientRect();
  gestures(doc, () => fr().left, () => fr().top, { pinch: true, swipe: () => S.settings.flow !== 'scroll' && !String(win.getSelection()) });
  doc.addEventListener('click', e => {
    if (Date.now() - (doc._supT || 0) < 450) return;
    if (String(win.getSelection()).trim() || e.target.closest('a[href]')) return;
    const r = fr(); tapAt(r.left + e.clientX, r.top + e.clientY);
  });
  doc.addEventListener('keyup', keyNav);
  doc.addEventListener('pointerdown', hideSelSoon);
}
function pdfTap(e) {
  if (Date.now() - (rv._supT || 0) < 450) return;
  if (String(getSelection()).trim()) return; tapAt(e.clientX, e.clientY);
}
gestures(rv, () => 0, () => 0, {});

function zonesSheet() {
  const z = S.settings.zones.slice();
  const draw = () => sheet(`<h3>Tap zones</h3><p class="small muted" style="margin-top:0">Tap a box to change what that part of the page does.</p>
    <div class="zgrid">${z.map((a, i) => `<button data-z="${i}" class="${a === 'menu' ? 'zm' : a === 'next' ? 'zn' : a === 'prev' ? 'zp' : ''}">${ACTIONS[a]}</button>`).join('')}</div>
    <div class="opt" style="margin-top:12px">${Object.keys(ZONE_PRESETS).map(k => `<button class="chip" data-p="${k}">${k}</button>`).join('')}</div>
    <button class="btn sm" id="zKeys" style="margin-top:8px">🎮 Buttons, remotes & volume keys</button>
    <label class="row small" style="margin-top:8px"><input type="checkbox" id="zg" style="width:auto" ${S.settings.gestures ? 'checked' : ''}> Swipe up/down on the left edge for brightness, pinch for text size</label>`, s => {
    const keys = Object.keys(ACTIONS);
    $$('[data-z]', s).forEach(b => b.onclick = () => { const i = +b.dataset.z; z[i] = keys[(keys.indexOf(z[i]) + 1) % keys.length]; setSetting('zones', z.slice()); draw(); });
    $$('[data-p]', s).forEach(b => b.onclick = () => { z.splice(0, 9, ...ZONE_PRESETS[b.dataset.p]); setSetting('zones', z.slice()); draw(); });
    $('#zg', s).onchange = e => setSetting('gestures', e.target.checked);
    $('#zKeys', s).onclick = buttonsSheet;
  });
  draw();
}

/* ---------- auto-scroll (smooth scroll, or a "rolling" line that turns the page) ---------- */
const A = R.auto = { on: false, paused: false, raf: 0, last: 0, acc: 0, frac: 0 };
function autoStart() {
  closeSheet(); toggleUI(false); Object.assign(A, { on: true, paused: false, acc: 0, frac: 0, last: performance.now() });
  $('#rRoll').classList.toggle('hide', !(R.kind === 'epub' && S.settings.flow !== 'scroll'));
  autoBar(); cancelAnimationFrame(A.raf); A.raf = requestAnimationFrame(autoLoop);
}
function autoStop() { A.on = false; cancelAnimationFrame(A.raf); $('#autoBar').classList.add('hide'); $('#rRoll').classList.add('hide'); }
function autoLoop(t) {
  if (!A.on || !R.b) return autoStop();
  const dt = Math.min(0.1, (t - A.last) / 1000); A.last = t; const sp = S.settings.autoSpeed;
  if (!A.paused && !document.hidden && $('#sheetWrap').classList.contains('hide')) {
    const scrollEl = R.kind === 'pdf' ? rv : S.settings.flow === 'scroll' && R.rend && R.rend.manager ? R.rend.manager.container : null;
    if (scrollEl) { A.frac += sp * 9 * dt; const px = Math.floor(A.frac); if (px) { scrollEl.scrollTop += px; A.frac -= px; } }
    else { A.acc += dt / Math.max(8, 76 - sp * 7); $('#rRoll').style.top = `calc(34px + ${A.acc * 100}% - ${A.acc * 68}px)`; if (A.acc >= 1) { A.acc = 0; pageNext(); } }
  }
  A.raf = requestAnimationFrame(autoLoop);
}
function autoBar() {
  const b = $('#autoBar'); b.classList.toggle('hide', !A.on);
  b.innerHTML = `<button class="ibtn" data-a="-">−</button><span class="small" style="min-width:64px;text-align:center">Speed ${S.settings.autoSpeed}</span><button class="ibtn" data-a="+">+</button><button class="ibtn" data-a="p">${A.paused ? '▶' : '⏸'}</button><button class="ibtn" data-a="x">✕</button>`;
  $$('[data-a]', b).forEach(x => x.onclick = () => {
    const a = x.dataset.a;
    if (a === '-' || a === '+') setSetting('autoSpeed', Math.max(1, Math.min(10, S.settings.autoSpeed + (a === '+' ? 1 : -1))));
    if (a === 'p') A.paused = !A.paused; if (a === 'x') return autoStop(); autoBar();
  });
}
function setAutoTurn() { } // replaced by auto-scroll

/* ---------- bookmarks with ribbon ---------- */
function bmOnPage(m) {
  if (R.kind === 'pdf') return m.page === R.page;
  if (!m.cfi || !R.loc) return false;
  try { const C = new ePub.CFI(); return C.compare(m.cfi, R.loc.start.cfi) >= 0 && C.compare(m.cfi, R.loc.end.cfi) <= 0; } catch { return m.cfi === R.loc.start.cfi; }
}
function toggleBookmark() {
  const b = R.b; const arr = S.bookmarks[b.id] = S.bookmarks[b.id] || [];
  const here = arr.filter(bmOnPage);
  if (here.length) { here.forEach(m => S.deleted[m.id] = Date.now()); S.bookmarks[b.id] = arr.filter(m => !here.includes(m)); hud('Bookmark removed'); }
  else {
    if (R.kind === 'epub') arr.push({ id: uid(), cfi: R.loc.start.cfi, pct: R.pct, label: `${R.chapter || 'Location'} · ${Math.round(R.pct * 100)}%`, created: Date.now() });
    else arr.push({ id: uid(), page: R.page, pct: R.pct, label: `Page ${R.page}`, created: Date.now() });
    hud('🔖 Bookmarked');
  }
  saveState(); ribbon();
}
function ribbon() { $('#rRibbon').classList.toggle('hide', !(R.b && (S.bookmarks[R.b.id] || []).some(bmOnPage))); }
$('#rMarkBtn').onclick = toggleBookmark;

/* ---------- page-turn animation, reading speed, time left ---------- */
function moonReloc() {
  const host = $('#rEpub');
  if (R.dir && S.settings.flow !== 'scroll' && S.settings.anim !== 'none' && host.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const from = S.settings.anim === 'fade' ? { opacity: 0.15 } : { transform: `translateX(${R.dir * 46}px)`, opacity: 0.35 };
    host.animate([from, { transform: 'none', opacity: 1 }], { duration: 230, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }
  R.dir = 0; learnSpeed(R.pct); ribbon();
  if (A.on) A.acc = 0;
}
function learnSpeed(pct) {
  const now = Date.now(), st = S.settings;
  if (R._lastPct != null && Date.now() - lastAct < 180000) {
    const dt = (now - R._lastT) / 1000, d = pct - R._lastPct;
    if (R.kind === 'epub') { const chars = totalChars(); if (chars && d > 0 && d < 0.03 && dt > 4 && dt < 600) { const w = d * chars / 5 / (dt / 60); if (w > 60 && w < 900) st.wpm = Math.round(st.wpm * 0.85 + w * 0.15); } }
    else if (R.page === R._lastPage + 1 && dt > 4 && dt < 900) st.spp = Math.round(st.spp * 0.85 + dt * 0.15);
  }
  R._lastPct = pct; R._lastT = now; R._lastPage = R.page;
}
function totalChars() { return R.book && R.book.locations.length() ? R.book.locations.length() * 1200 : 0; }
const stepOf = cfi => +((/^epubcfi\(\/6\/(\d+)/.exec(cfi || '') || [])[1] || 0);
function chapterEndPct() {
  if (!R.book || !R.book.locations.length()) return null;
  const locs = R.book.locations._locations || []; if (!R.locSteps || R.locSteps.length !== locs.length) R.locSteps = locs.map(stepOf);
  const cur = stepOf(R.loc.start.cfi); const i = R.locSteps.findIndex(s => s > cur);
  return i < 0 ? 1 : i / R.locSteps.length;
}
function ticks() {
  const el = $('#rTicks'); if (!el) return;
  if (R.kind !== 'epub' || !R.book || !R.book.locations.length()) { el.innerHTML = ''; return; }
  if (el.dataset.b === R.b.id) return; el.dataset.b = R.b.id;
  const locs = R.book.locations._locations || []; const marks = []; let last = -1;
  locs.forEach((c, i) => { const s = stepOf(c); if (s !== last) { if (i) marks.push(i / locs.length); last = s; } });
  el.innerHTML = marks.slice(0, 200).map(p => `<i style="left:${p * 100}%"></i>`).join('');
}
function updInfo() {
  if (R.kind !== 'epub' || !R.loc) return;
  const s = R.loc.start;
  R.chapter = tocLabel(s.href) || R.chapter;
  let pct = s.percentage; if (R.book.locations.length()) pct = R.book.locations.percentageFromCfi(s.cfi);
  R.pct = pct || 0;
  const chars = totalChars(), wpm = S.settings.wpm;
  const left = chars ? (1 - R.pct) * chars / 5 / wpm * 60 : 0;
  const ce = chars ? chapterEndPct() : null; const cleft = ce != null ? Math.max(0, ce - R.pct) * chars / 5 / wpm * 60 : 0;
  $('#rChapName').textContent = R.chapter;
  const pg = s.displayed ? `${s.displayed.page}/${s.displayed.total}` : '';
  $('#rPageInfo').textContent = pg + (ce != null ? `${pg ? ' · ' : ''}${cleft < 60 ? '<1 min' : fmtDur(cleft)} left in chapter` : '');
  $('#rPct').textContent = Math.round(R.pct * 100) + '%' + (left ? ` · ${fmtDur(left)} left` : '');
  $('#rSliderL').textContent = Math.round(R.pct * 100) + '%';
  $('#rSliderR').textContent = left ? fmtDur(left) + ' left' : '';
  const sl = $('#rSlider'); if (!sl._drag) { sl.value = R.pct * 1000; sl.style.setProperty('--p', R.pct * 100 + '%'); }
  ticks(); ribbon();
}
function pdfInfo() {
  const n = R.pdf.numPages; R.pct = n > 1 ? (R.page - 1) / (n - 1) : 1;
  const left = (n - R.page) * S.settings.spp;
  $('#rPageInfo').textContent = `Page ${R.page} of ${n}`; $('#rPct').textContent = Math.round(R.pct * 100) + '%' + (left > 30 ? ` · ${fmtDur(left)} left` : '');
  $('#rChapName').textContent = ''; $('#rSliderL').textContent = R.page; $('#rSliderR').textContent = n;
  const sl = $('#rSlider'); if (!sl._drag) { sl.value = R.pct * 1000; sl.style.setProperty('--p', R.pct * 100 + '%'); }
  if (R._lastPage !== R.page) learnSpeed(R.pct);
  ribbon();
}

/* ---------- display sheet ---------- */
function styleSheet() {
  const st = S.settings; const isPdf = R.kind === 'pdf';
  const ch = (k, v, l) => `<button class="chip ${JSON.stringify(st[k]) === JSON.stringify(v) ? 'on' : ''}" data-k="${k}" data-v='${JSON.stringify(v)}'>${l}</button>`;
  const sw = Object.entries(THEMES).filter(([k]) => k !== 'custom').map(([k, [bg, tx]]) => `<button data-k="theme" data-v='"${k}"' class="${st.theme === k ? 'on' : ''}" style="background:${bg};color:${tx};font-weight:700">Aa</button>`).join('')
    + `<button data-k="theme" data-v='"custom"' class="${st.theme === 'custom' ? 'on' : ''}" style="background:${st.customBg};color:${st.customTx};font-weight:700">🎨</button>`;
  sheet(`<h3>Display</h3>
    <div class="tpl" style="grid-template-columns:repeat(6,1fr)">${sw}</div>
    ${st.theme === 'custom' ? `<div class="row" style="margin-top:10px"><label class="grow small">Page <input type="color" id="cBg" value="${st.customBg}"></label><label class="grow small">Text <input type="color" id="cTx" value="${st.customTx}"></label></div>` : ''}
    ${isPdf ? '' : `<label class="f">Background texture</label><div class="opt">${ch('texture', 'none', 'Plain')}${ch('texture', 'paper', 'Paper')}${ch('texture', 'linen', 'Linen')}${ch('texture', 'vignette', 'Vignette')}</div>`}
    <label class="f">Brightness <span class="muted">(or swipe the left edge)</span></label><input type="range" id="stBr" min="20" max="100" value="${st.bright}">
    <label class="f">Blue-light filter</label><input type="range" id="stWarm" min="0" max="60" value="${st.warm}">
    ${isPdf ? `<label class="f">Zoom</label><div class="opt">${[1, 1.1, 1.25, 1.5, 2].map(z => ch('pdfZoom', z, z === 1 ? 'Fit width' : Math.round(z * 100) + '%')).join('')}</div><p class="small muted">110–125% trims white margins.</p>` : `
    <label class="f">Text size <span class="muted">(or pinch)</span></label><div class="row"><button class="btn" id="fsM">A−</button><div class="grow" style="text-align:center" id="fsV">${st.fs}%</div><button class="btn" id="fsP">A+</button></div>
    <label class="f">Font</label><div class="opt">${ch('font', 'publisher', 'Original')}${ch('font', 'serif', 'Serif')}${ch('font', 'sans', 'Sans')}${ch('font', 'palatino', 'Palatino')}${ch('font', 'hindi', 'Hindi')}${ch('font', 'mono', 'Mono')}${(CFG.fonts || []).map(f => ch('font', 'custom:' + f, esc(f))).join('')}<button class="chip" id="addFont">＋ Add font</button></div>
    <label class="f">Line spacing</label><div class="opt">${[1.2, 1.4, 1.5, 1.7, 2].map(v => ch('lh', v, v)).join('')}</div>
    <label class="f">Paragraph spacing</label><div class="opt">${ch('paraSpace', 'orig', 'Original')}${ch('paraSpace', 0, 'None')}${ch('paraSpace', 0.6, 'Small')}${ch('paraSpace', 1.2, 'Large')}</div>
    <label class="f">First-line indent</label><div class="opt">${ch('indent', 'orig', 'Original')}${ch('indent', 'none', 'None')}${ch('indent', '1.5em', 'Indent')}</div>
    <label class="f">Letter spacing</label><div class="opt">${ch('letter', 0, 'Normal')}${ch('letter', 0.02, 'Wide')}${ch('letter', 0.05, 'Wider')}${ch('bold', false, 'Regular')}${ch('bold', true, '<b>Bold text</b>')}</div>
    <label class="f">Margins</label><div class="opt">${['Narrow', 'Normal', 'Wide', 'Extra'].map((l, i) => ch('margin', i, l)).join('')}</div>
    <label class="f">Layout</label><div class="opt">${ch('flow', 'paginated', 'Pages')}${ch('flow', 'scroll', 'Scroll')}${ch('spread', true, 'Two pages (wide)')}${ch('spread', false, 'Single page')}${ch('justify', true, 'Justified')}${ch('justify', false, 'Left aligned')}</div>
    <label class="f">Page turn animation</label><div class="opt">${ch('anim', 'slide', 'Slide')}${ch('anim', 'fade', 'Fade')}${ch('anim', 'none', 'None')}</div>`}
    <label class="f">Controls</label><div class="opt"><button class="chip" id="zEdit">▦ Tap zones & gestures</button><button class="chip" id="aGo">⇣ Start auto-scroll</button></div>`, s => {
    $$('[data-k]', s).forEach(x => x.onclick = async () => {
      const k = x.dataset.k, v = JSON.parse(x.dataset.v); const needRerender = ['flow', 'spread', 'margin'].includes(k);
      setSetting(k, v);
      if (k === 'theme' && v !== 'custom') setSetting(isDark() ? 'nightTheme' : 'dayTheme', v);
      if (k === 'font') await loadCustomFont();
      applyTheme();
      if (R.kind === 'epub') {
        if (needRerender) { const at = R.loc && R.loc.start.cfi; R.rend.destroy(); await renderEpub(at); }
        else { if (k === 'font') R.rend.getContents().forEach(c => injectDocCSS(c.document)); styleEpub(); }
      } else if (k === 'pdfZoom') { const p = R.page; layoutPdf(); R.pdfGo(p, true); }
      styleSheet();
    });
    $('#stBr', s).oninput = e => { S.settings.bright = +e.target.value; applyTheme(); };
    $('#stBr', s).onchange = e => setSetting('bright', +e.target.value);
    $('#stWarm', s).oninput = e => { S.settings.warm = +e.target.value; applyTheme(); };
    $('#stWarm', s).onchange = e => setSetting('warm', +e.target.value);
    const cb = $('#cBg', s), ct = $('#cTx', s);
    if (cb) { const upd = () => { S.settings.customBg = cb.value; S.settings.customTx = ct.value; applyTheme(); if (R.rend) styleEpub(); }; cb.oninput = ct.oninput = upd; cb.onchange = ct.onchange = () => { setSetting('customBg', cb.value); setSetting('customTx', ct.value); }; }
    $('#zEdit', s).onclick = zonesSheet; $('#aGo', s).onclick = autoStart;
    if (!isPdf) {
      $('#addFont', s).onclick = addFont;
      const fs = d => { setSetting('fs', Math.max(60, Math.min(250, st.fs + d))); $('#fsV', s).textContent = S.settings.fs + '%'; R.rend.themes.fontSize(S.settings.fs + '%'); };
      $('#fsM', s).onclick = () => fs(-10); $('#fsP', s).onclick = () => fs(10);
    }
  });
}

/* ---------- reading stats for this book ---------- */
function bookStats() {
  const b = R.b; const spent = (S.bt || {})[b.id] || 0; const chars = totalChars();
  const left = R.kind === 'epub' ? (chars ? (1 - R.pct) * chars / 5 / S.settings.wpm * 60 : 0) : (R.pdf.numPages - R.page) * S.settings.spp;
  const hl = S.highlights.filter(h => h.bookId === b.id).length, bm = (S.bookmarks[b.id] || []).length, wd = (S.words || []).filter(w => w.bookId === b.id).length;
  sheet(`<h3>📊 ${esc(meta(b).title)}</h3><div class="stat">
    <div class="card"><b>${Math.round(R.pct * 100)}%</b><span class="small muted">read</span></div>
    <div class="card"><b>${fmtDur(spent)}</b><span class="small muted">time spent reading</span></div>
    <div class="card"><b>${left ? fmtDur(left) : '–'}</b><span class="small muted">estimated time left</span></div>
    <div class="card"><b>${R.kind === 'epub' ? S.settings.wpm : Math.round(S.settings.spp)}</b><span class="small muted">${R.kind === 'epub' ? 'your words per minute' : 'seconds per page'}</span></div>
    <div class="card"><b>${hl}</b><span class="small muted">highlights</span></div>
    <div class="card"><b>${bm} · ${wd}</b><span class="small muted">bookmarks · words looked up</span></div></div>
    <p class="small muted">Your reading speed is learned as you turn pages, so "time left" gets more accurate the more you read.</p>`);
}
$('#rDN').onclick = dayNight;
$('#rMore').onclick = () => sheet(`<h3>${esc(meta(R.b).title)}</h3><div class="list">
  <button id="mStats">📊 Reading stats</button>
  <button id="mAuto">${A.on ? '⏹ Stop auto-scroll' : '⇣ Auto-scroll'}</button>
  <button id="mZones">▦ Tap zones & gestures</button>
  <button id="mKeys">🎮 Buttons, remotes & volume keys${R.remote ? ' (remote on)' : ''}</button>
  <button id="mInfo">ℹ Book details</button>
  ${matchBook(R.b, 'audio') ? '<button id="mAud">🎧 Play the audiobook version</button>' : ''}
  <button id="mFull">⛶ Full screen</button>
  <button id="mSync">☁ Sync now</button></div>`, s => {
  $('#mStats', s).onclick = bookStats; $('#mZones', s).onclick = zonesSheet; $('#mKeys', s).onclick = buttonsSheet;
  $('#mAuto', s).onclick = () => { closeSheet(); A.on ? autoStop() : autoStart(); };
  $('#mInfo', s).onclick = () => bookSheet(R.b);
  const a = $('#mAud', s); if (a) a.onclick = async () => { closeSheet(); const ab = matchBook(R.b, 'audio'); const p = prog(ab.id) || {}; await P.load(ab, { autoplay: true }); toast('Playing audiobook · ' + Math.round((p.pct || 0) * 100) + '%'); };
  $('#mFull', s).onclick = () => { closeSheet(); document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => toast('Full screen is not available here')); };
  $('#mSync', s).onclick = () => { closeSheet(); saveReaderProgress(); syncNow(true); };
});

/* ---------- read aloud with the spoken sentence highlighted ---------- */
async function pageSentences() {
  const loc = R.rend.currentLocation(); const cs = R.rend.getContents();
  const c = cs.find(x => x.sectionIndex === loc.start.index) || cs[0];
  const a = c.range(loc.start.cfi); const ce = cs.find(x => x.sectionIndex === loc.end.index) === c ? c.range(loc.end.cfi) : null;
  const doc = c.document; const win = c.window; const b = ce || { endContainer: doc.body, endOffset: doc.body.childNodes.length };
  const page = doc.createRange(); page.setStart(a.startContainer, a.startOffset); page.setEnd(b.endContainer, b.endOffset);
  const nodes = []; let full = '';
  const tw = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (!page.intersectsNode(n)) continue;
    const s = n === page.startContainer ? page.startOffset : 0, e = n === page.endContainer ? page.endOffset : n.length;
    if (e > s) { nodes.push({ n, s, at: full.length }); full += n.data.slice(s, e); }
  }
  const pos = off => { for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i].at <= off) return [nodes[i].n, nodes[i].s + off - nodes[i].at]; return [nodes[0].n, nodes[0].s]; };
  const out = []; const re = /[^.!?।]+[.!?।"”’)]*\s*/g; let m, carry = -1;
  while ((m = re.exec(full))) {
    if (/^\s*(\d+|[ivxlc]+|[A-Z])\.\s*$/i.test(m[0])) { if (carry < 0) carry = m.index; continue; } // "4." or "iv." heading numbers
    const st = carry >= 0 ? carry : m.index; carry = -1;
    const text = full.slice(st, m.index + m[0].length).replace(/\s+/g, ' ').trim(); if (!text) continue;
    const r = doc.createRange(); const [sn, so] = pos(st), [en, eo] = pos(m.index + m[0].trimEnd().length);
    try { r.setStart(sn, so); r.setEnd(en, eo); } catch { }
    out.push({ text, range: r });
  }
  return { list: out, win };
}
function ttsMark(win, range) { try { if (win && win.CSS && win.CSS.highlights) { if (range) win.CSS.highlights.set('tts', new win.Highlight(range)); else win.CSS.highlights.delete('tts'); } } catch { } }
async function ttsReadPage() {
  if (!R.tts || !R.tts.on) return;
  const voice = speechSynthesis.getVoices().find(v => v.name === S.settings.ttsVoice);
  speechSynthesis.cancel();
  let list = [], win = null;
  if (R.kind === 'epub') { try { ({ list, win } = await pageSentences()); } catch (e) { console.warn(e); } }
  if (!list.length) { const text = (await visibleText()).replace(/\s+/g, ' ').trim(); list = (text.match(/[^.!?।]+[.!?।"”’)]*\s*/g) || (text ? [text] : [])).map(t => ({ text: t.trim() })); }
  if (!list.length) return ttsNextPage();
  list.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p.text); u.rate = S.settings.ttsRate; if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.onstart = () => { ttsMark(win, p.range); $('#ttsInfo').textContent = `Reading aloud · ${i + 1}/${list.length}`; };
    if (i === list.length - 1) u.onend = () => { ttsMark(win, null); if (R.tts && R.tts.on && !R.tts.paused) ttsNextPage(); };
    speechSynthesis.speak(u);
  });
}
const _ttsStop = ttsStop;
window.ttsStop = function () { _ttsStop(); try { R.rend && R.rend.getContents().forEach(c => ttsMark(c.window, null)); } catch { } };
