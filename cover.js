/* Pustak — Cover Studio: design a cover, find the real one online, AI artwork, restore original; covers sync via Drive app data */
'use strict';
S.coverMeta = S.coverMeta || {};
const PALETTES = [
  ['#ea580c', '#7c2d12', '#ffd666', '#ffffff'], ['#1e3a6e', '#0b1630', '#8cc0ff', '#ffffff'], ['#2a1e50', '#0b0b1e', '#ffbe5a', '#ffffff'],
  ['#f4ecd8', '#e8dcc0', '#9a3412', '#2b2118'], ['#0f3d2e', '#06201a', '#e9c46a', '#f5f1e6'], ['#111111', '#111111', '#ffdd00', '#ffffff'],
  ['#fde2e4', '#f9c6cf', '#c0265b', '#3b1020'], ['#e6f2ef', '#c9e4dc', '#127a5e', '#123326'], ['#5b2a86', '#2e1047', '#ff8fd0', '#ffffff'], ['#d9d4c7', '#bfb8a6', '#b91c1c', '#1a1a1a']
];
const COVER_FONTS = { serif: 'Georgia, "Noto Serif", serif', display: '"Playfair Display", Georgia, serif', sans: '"Inter", system-ui, sans-serif', poster: '"Bebas Neue", Impact, "Arial Narrow", sans-serif', hindi: '"Noto Sans Devanagari", "Mangal", sans-serif' };
const STYLES = { sun: 'Sunrise', minimal: 'Minimal', classic: 'Classic', bold: 'Bold type', band: 'Bands', geo: 'Shapes', night: 'Night sky', rain: 'Rain', photo: 'Blurred photo', art: 'Artwork' };
let fontsAsked = false;
function askFonts() {
  if (fontsAsked) return; fontsAsked = true;
  const l = document.createElement('link'); l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Playfair+Display:wght@700&family=Noto+Sans+Devanagari:wght@600&display=swap';
  document.head.appendChild(l);
}
function rnd(seed) { let s = seed || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function fitLines(ctx, text, maxW, maxH, font, weight, start, max = 5) {
  for (let fs = start; fs >= 22; fs -= 2) {
    ctx.font = `${weight} ${fs}px ${font}`; const lines = wrapLines(ctx, text, maxW);
    if (lines.length <= max && lines.length * fs * 1.12 <= maxH && lines.every(l => ctx.measureText(l).width <= maxW)) return { fs, lines };
  }
  ctx.font = `${weight} 22px ${font}`; return { fs: 22, lines: wrapLines(ctx, text, maxW).slice(0, max) };
}
function drawText(ctx, lines, fs, x, y, align = 'center', lh = 1.12) { ctx.textAlign = align; ctx.textBaseline = 'top'; lines.forEach((l, i) => ctx.fillText(l, x, y + i * fs * lh)); return y + lines.length * fs * lh; }
function cover2(ctx, W, H, img, blur, dark) {
  const s = Math.max(W / img.width, H / img.height);
  ctx.save(); if (blur) ctx.filter = `blur(${blur}px) brightness(${dark})`; ctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s); ctx.restore();
}
// draws one cover design onto a canvas
async function paintCover(cv, o) {
  const sq = o.square; const W = sq ? 800 : 600, H = sq ? 800 : 900; cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'); const [c1, c2, ac, tx] = o.pal; const F = COVER_FONTS[o.font] || COVER_FONTS.serif; const R0 = rnd(hash(o.title) + 7);
  try { await document.fonts.load(`700 40px ${F.split(',')[0]}`); } catch { }
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, c1); g.addColorStop(1, c2); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const T = o.upper ? o.title.toUpperCase() : o.title, A = o.author || '';
  const pad = W * 0.09; let img = o.img;
  if ((o.style === 'photo' || o.style === 'art') && !img) o.style = 'sun';
  const title = (y, maxH, size, color = tx, align = 'center', weight = 700, x) => { ctx.fillStyle = color; const f = fitLines(ctx, T, W - pad * 2, maxH, F, weight, size); return drawText(ctx, f.lines, f.fs, x ?? (align === 'center' ? W / 2 : pad), y, align); };
  const author = (y, color = ac, size = W * 0.04, align = 'center', x) => { ctx.fillStyle = color; ctx.font = `600 ${size}px ${o.font === 'poster' ? COVER_FONTS.sans : F}`; ctx.textAlign = align; ctx.textBaseline = 'top'; ctx.fillText(o.authorCaps ? A.toUpperCase() : A, x ?? (align === 'center' ? W / 2 : pad), y, W - pad * 2); };
  switch (o.style) {
    case 'sun': {
      const cx = W / 2, cy = H * 0.36;
      [[W * 0.36, 0.16], [W * 0.27, 0.35], [W * 0.18, 1]].forEach(([r, a]) => { ctx.globalAlpha = a; ctx.fillStyle = ac; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); });
      ctx.globalAlpha = 1; ctx.fillStyle = '#ffffffdd'; for (let i = 0; i < 5; i++) ctx.fillRect(cx - W * 0.28 + i * W * 0.115, H * 0.56 - i * H * 0.03, W * 0.08, i * H * 0.03 + 4);
      title(H * 0.63, H * 0.24, W * 0.1); author(H * 0.9); break;
    }
    case 'minimal': {
      ctx.fillStyle = ac; ctx.fillRect(pad, H * 0.14, W * 0.16, 6);
      const y = title(H * 0.2, H * 0.5, W * 0.12, tx, 'left'); author(Math.max(y + 24, H * 0.84), ac, W * 0.045, 'left'); break;
    }
    case 'classic': {
      ctx.strokeStyle = ac; ctx.lineWidth = 4; ctx.strokeRect(W * 0.06, H * 0.05, W * 0.88, H * 0.9); ctx.lineWidth = 1.5; ctx.strokeRect(W * 0.085, H * 0.07, W * 0.83, H * 0.86);
      ctx.fillStyle = ac; ctx.font = `${W * 0.09}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('❦', W / 2, H * 0.2);
      const y = title(H * 0.3, H * 0.36, W * 0.1, tx); ctx.fillStyle = ac; ctx.fillRect(W / 2 - 40, y + 20, 80, 2); author(y + 44, tx, W * 0.042); break;
    }
    case 'bold': {
      ctx.fillStyle = tx; const words = T.toUpperCase().split(/\s+/).slice(0, 6); let y = pad;
      const avail = H * 0.72; const per = Math.min(W * 0.3, avail / words.length / 0.92);
      for (const w of words) { let fs = per; ctx.font = `800 ${fs}px ${F}`; while (ctx.measureText(w).width > W - pad * 2 && fs > 20) { fs -= 4; ctx.font = `800 ${fs}px ${F}`; } ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(w, pad, y); y += fs * 0.92; }
      ctx.fillStyle = ac; ctx.fillRect(pad, H * 0.86, W * 0.12, 8); author(H * 0.89, ac, W * 0.045, 'left'); break;
    }
    case 'band': {
      ctx.fillStyle = c1; ctx.fillRect(0, 0, W, H); ctx.fillStyle = tx === '#ffffff' ? '#f6f1e7' : '#ffffff'; ctx.fillRect(0, H * 0.33, W, H * 0.34);
      ctx.fillStyle = ac; ctx.fillRect(0, H * 0.33 - 6, W, 6); ctx.fillRect(0, H * 0.67, W, 6);
      title(H * 0.37, H * 0.26, W * 0.09, '#1a1a1a'); author(H * 0.75, tx === '#ffffff' ? '#ffffff' : tx, W * 0.045); break;
    }
    case 'geo': {
      for (let i = 0; i < 9; i++) { ctx.globalAlpha = 0.18 + R0() * 0.3; ctx.fillStyle = i % 2 ? ac : tx; const r = W * (0.08 + R0() * 0.25); ctx.beginPath(); if (i % 3) ctx.arc(R0() * W, R0() * H * 0.6, r, 0, 7); else { const x = R0() * W, y = R0() * H * 0.6; ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r); ctx.lineTo(x - r, y + r); } ctx.fill(); }
      ctx.globalAlpha = 1; title(H * 0.62, H * 0.24, W * 0.1); author(H * 0.9); break;
    }
    case 'night': {
      for (let i = 0; i < 90; i++) { ctx.globalAlpha = 0.3 + R0() * 0.7; ctx.fillStyle = '#fffbe8'; ctx.fillRect(R0() * W, R0() * H * 0.5, 2, 2); }
      ctx.globalAlpha = 1; ctx.fillStyle = ac; ctx.beginPath(); ctx.arc(W * 0.72, H * 0.2, W * 0.07, 0, 7); ctx.fill();
      ctx.fillStyle = '#00000055'; ctx.beginPath(); ctx.moveTo(0, H * 0.62); ctx.lineTo(W * 0.3, H * 0.44); ctx.lineTo(W * 0.55, H * 0.56); ctx.lineTo(W * 0.8, H * 0.4); ctx.lineTo(W, H * 0.5); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
      title(H * 0.64, H * 0.22, W * 0.095); author(H * 0.9); break;
    }
    case 'rain': {
      ctx.strokeStyle = ac; ctx.lineWidth = 3; ctx.globalAlpha = 0.6; for (let i = 0; i < 70; i++) { const x = R0() * W, y = R0() * H * 0.62; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 14, y + 44); ctx.stroke(); }
      ctx.globalAlpha = 1; title(H * 0.66, H * 0.2, W * 0.095); author(H * 0.9); break;
    }
    case 'photo': {
      cover2(ctx, W, H, img, 14, 0.5); const gg = ctx.createLinearGradient(0, H * 0.4, 0, H); gg.addColorStop(0, '#0000'); gg.addColorStop(1, '#000a'); ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H);
      title(H * 0.55, H * 0.28, W * 0.1, '#ffffff'); author(H * 0.88, ac); break;
    }
    case 'art': {
      const ah = H * 0.66; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, ah); ctx.clip(); cover2(ctx, W, ah, img, 0, 1); ctx.restore();
      ctx.fillStyle = ac; ctx.fillRect(0, ah, W, 6);
      title(ah + H * 0.04, H * 0.18, W * 0.085); author(H * 0.92 - W * 0.02); break;
    }
  }
  if (o.subtitle) { ctx.fillStyle = tx; ctx.globalAlpha = 0.85; ctx.font = `italic ${W * 0.034}px ${COVER_FONTS.serif}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(o.subtitle, W / 2, H * 0.05, W - pad * 2); ctx.globalAlpha = 1; }
}
async function paletteFrom(dataURL) {
  try {
    const im = await loadImg(dataURL); const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data; let r = 0, g = 0, b = 0, n = 0, best = [0, 0, 0], sat = -1;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mx - mn > sat && mx > 60) { sat = mx - mn; best = [d[i], d[i + 1], d[i + 2]]; } }
    const hex = (a) => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
    const avg = [r / n, g / n, b / n]; const light = (avg[0] * 0.3 + avg[1] * 0.59 + avg[2] * 0.11) > 140;
    return [hex(avg), hex(avg.map(v => v * 0.55)), hex(best), light ? '#1a1a1a' : '#ffffff'];
  } catch { return null; }
}

/* ---------- saving & syncing custom covers ---------- */
async function saveCover(b, dataURL, how) {
  await setCover(b.id, dataURL); const at = Date.now();
  S.coverMeta[b.id] = { at, how }; await IDB.set('coverAt:' + b.id, at); saveState(); renderAll(); if (P.book === b) P.render();
  uploadCover(b.id).catch(() => { });
}
async function uploadCover(id) {
  const m = S.coverMeta[id]; if (!m || m.removed || !CFG.signedIn || !tokenOK() || window.PUSTAK_DEMO) return;
  const blob = await (await fetch(COVERS[id])).blob();
  if (m.fid) { const r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${m.fid}?uploadType=media`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + TOK.token, 'Content-Type': 'image/jpeg' }, body: blob }); if (r.ok) { m.up = m.at; saveState(); return; } }
  const bd = 'cov' + uid(); const meta = JSON.stringify({ name: 'cover-' + hash(id) + '.jpg', parents: ['appDataFolder'] });
  const body = new Blob([`--${bd}\r\nContent-Type: application/json\r\n\r\n${meta}\r\n--${bd}\r\nContent-Type: image/jpeg\r\n\r\n`, blob, `\r\n--${bd}--`]);
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { Authorization: 'Bearer ' + TOK.token, 'Content-Type': 'multipart/related; boundary=' + bd }, body });
  if (r.ok) { m.fid = (await r.json()).id; m.up = m.at; saveState(); }
}
// after each sync: fetch covers designed on another device, upload ones made here while offline
async function syncCovers() {
  if (!CFG.signedIn || !tokenOK() || window.PUSTAK_DEMO) return;
  for (const [id, m] of Object.entries(S.coverMeta)) {
    const mine = await IDB.get('coverAt:' + id) || 0;
    if (m.removed) { if (mine < m.at && COVERS[id]) { delete COVERS[id]; await IDB.del('cover:' + id); await IDB.set('coverAt:' + id, m.at); } continue; }
    if (mine >= m.at) { if (!m.up || m.up < m.at) uploadCover(id).catch(() => { }); continue; }
    if (!m.fid) continue;
    try { const blob = await (await gapi(`files/${m.fid}?alt=media`)).blob(); await setCover(id, await shrinkToDataURL(blob, 600)); await IDB.set('coverAt:' + id, m.at); } catch (e) { console.warn('cover sync', e); }
  }
  renderAll();
}
async function restoreCover(b) {
  delete COVERS[b.id]; await IDB.del('cover:' + b.id); S.coverMeta[b.id] = { at: Date.now(), removed: true }; await IDB.set('coverAt:' + b.id, S.coverMeta[b.id].at); saveState();
  try {
    if (b.coverId) { const blob = b.local ? LOCAL[b.coverId] : await (await gapi(`files/${b.coverId}?alt=media`)).blob(); await setCover(b.id, await shrinkToDataURL(blob)); }
    else if (b.type === 'epub') await setCover(b.id, await epubCover(b));
    else if (b.type === 'pdf') await setCover(b.id, await pdfCover(b));
  } catch (e) { console.warn(e); }
  renderAll(); toast(COVERS[b.id] ? 'Original cover restored' : 'No cover inside this file, so a plain design is shown');
}

/* ---------- finding the real cover online ---------- */
async function searchCovers(title, author) {
  const out = [];
  const ol = fetch(`https://openlibrary.org/search.json?title=${encodeURIComponent(title)}${author ? '&author=' + encodeURIComponent(author) : ''}&limit=12&fields=title,author_name,first_publish_year,cover_i,edition_count`).then(r => r.json()).then(j => {
    for (const d of j.docs || []) if (d.cover_i) out.push({ src: 'Open Library', title: d.title, author: (d.author_name || [])[0] || '', year: d.first_publish_year || '', thumb: `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`, big: `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` });
  }).catch(() => { });
  const gb = fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent('intitle:' + title + (author ? ' inauthor:' + author : ''))}&maxResults=12&printType=books`).then(r => r.json()).then(j => {
    for (const v of j.items || []) { const i = v.volumeInfo || {}; const l = i.imageLinks || {}; const t = (l.thumbnail || l.smallThumbnail || '').replace('http:', 'https:').replace('&edge=curl', ''); if (t) out.push({ src: 'Google Books', title: i.title, author: (i.authors || [])[0] || '', year: (i.publishedDate || '').slice(0, 4), thumb: t, big: t.replace(/zoom=\d/, 'zoom=0') }); }
  }).catch(() => { });
  await Promise.all([ol, gb]); return out;
}
async function useOnlineCover(b, r) {
  for (const url of [r.big, r.thumb]) {
    try { const res = await fetch(url); if (!res.ok) continue; const blob = await res.blob(); if (blob.size < 1200) continue; return saveCover(b, await shrinkToDataURL(blob, 600), 'online'); } catch { }
    try { const im = await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = url; }); const c = document.createElement('canvas'); const s = Math.min(1, 600 / Math.max(im.width, im.height)); c.width = im.width * s; c.height = im.height * s; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return saveCover(b, c.toDataURL('image/jpeg', 0.85), 'online'); } catch { }
  }
  toast('Could not download that cover. Try another one.');
}

/* ---------- AI artwork (Gemini image model, optional) ---------- */
async function aiArtwork(b, extra) {
  if (window.PUSTAK_DEMO) throw new Error('AI artwork works in your own copy of the app (needs a Gemini key).');
  if (!CFG.aiKey || CFG.aiProvider !== 'gemini') throw new Error('AI artwork needs a Google Gemini key (Settings → AI).');
  const m = meta(b);
  const prompt = `Book cover artwork, no text, no letters, no words. For a book titled "${m.title}"${m.author ? ' by ' + m.author : ''}. ${extra || 'Evocative, elegant, painterly illustration that captures the mood and theme of the book.'} ${b.type === 'audio' ? 'Square composition.' : 'Portrait 2:3 composition.'} Leave calm space for a title.`;
  const model = CFG.imgModel || 'gemini-2.5-flash-image';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': CFG.aiKey }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }) });
  const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message || 'Image generation failed') + ' (image models may need billing enabled on your Gemini key)');
  const part = (j.candidates && j.candidates[0].content.parts || []).find(p => p.inlineData);
  if (!part) throw new Error('The model returned no image. Try again or change the description.');
  return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
}

/* ---------- the studio ---------- */
async function coverStudio(b, tab = 'design') {
  askFonts();
  const m = meta(b); const sq = b.type === 'audio' || !!b.audio;
  const st = Object.assign({ style: 'sun', pal: PALETTES[hash(b.id) % PALETTES.length], font: 'serif', upper: false, authorCaps: true, title: m.title, author: m.author, subtitle: '', art: null }, coverStudio.last && coverStudio.last.id === b.id ? coverStudio.last.st : {});
  coverStudio.last = { id: b.id, st };
  const fromCover = COVERS[b.id] ? await paletteFrom(COVERS[b.id]) : null;
  const tabs = `<div class="chips">${[['design', '🎨 Design'], ['online', '🔎 Find online'], ['ai', '✨ AI artwork'], ['more', '⋯ More']].map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>`;
  const bindTabs = s => $$('[data-tab]', s).forEach(x => x.onclick = () => coverStudio(b, x.dataset.tab));
  if (tab === 'design') {
    sheet(`<h3>Cover Studio</h3>${tabs}
      <div style="display:flex;justify-content:center;margin:10px 0"><canvas id="csCv" style="width:${sq ? 220 : 180}px;border-radius:10px;box-shadow:0 10px 30px #000a"></canvas></div>
      <label class="f">Style</label><div class="opt">${Object.entries(STYLES).filter(([k]) => (k !== 'photo' || COVERS[b.id] || st.art) && (k !== 'art' || st.art || COVERS[b.id])).map(([k, l]) => `<button class="chip ${st.style === k ? 'on' : ''}" data-st="${k}">${l}</button>`).join('')}</div>
      <label class="f">Colours</label><div class="opt">${fromCover ? `<button class="chip" data-pf="1" style="background:linear-gradient(135deg,${fromCover[0]},${fromCover[2]});color:${fromCover[3]}">From cover</button>` : ''}${PALETTES.map((p, i) => `<button class="sw ${st.pal === p ? 'on' : ''}" data-pal="${i}" style="background:linear-gradient(135deg,${p[0]} 50%,${p[2]} 50%)"></button>`).join('')}</div>
      <label class="f">Font</label><div class="opt">${Object.keys(COVER_FONTS).map(k => `<button class="chip ${st.font === k ? 'on' : ''}" data-ft="${k}">${{ serif: 'Serif', display: 'Elegant', sans: 'Modern', poster: 'Poster', hindi: 'हिंदी' }[k]}</button>`).join('')}<button class="chip ${st.upper ? 'on' : ''}" id="csUp">ABC caps</button></div>
      <div class="row"><div class="grow"><label class="f">Title</label><input id="csT" value="${esc(st.title)}"></div><div class="grow"><label class="f">Author</label><input id="csA" value="${esc(st.author)}"></div></div>
      <label class="f">Small line at the top <span class="muted">(optional, e.g. "A novel" or a series name)</span></label><input id="csS" value="${esc(st.subtitle)}">
      <div class="row" style="margin-top:14px"><button class="btn pri grow" id="csSave">✓ Use this cover</button><button class="btn" id="csShuffle">🎲 Surprise me</button></div>`, async s => {
      bindTabs(s); const cv = $('#csCv', s);
      const img = async () => st.art ? loadImg(st.art) : COVERS[b.id] ? loadImg(COVERS[b.id]) : null;
      const draw = async () => paintCover(cv, Object.assign({}, st, { square: sq, img: (st.style === 'photo' || st.style === 'art') ? await img() : null }));
      $$('[data-st]', s).forEach(x => x.onclick = () => { st.style = x.dataset.st; $$('[data-st]', s).forEach(y => y.classList.toggle('on', y === x)); draw(); });
      $$('[data-pal]', s).forEach(x => x.onclick = () => { st.pal = PALETTES[+x.dataset.pal]; $$('[data-pal]', s).forEach(y => y.classList.toggle('on', y === x)); draw(); });
      const pf = $('[data-pf]', s); if (pf) pf.onclick = () => { st.pal = fromCover; draw(); };
      $$('[data-ft]', s).forEach(x => x.onclick = () => { st.font = x.dataset.ft; $$('[data-ft]', s).forEach(y => y.classList.toggle('on', y === x)); draw(); });
      $('#csUp', s).onclick = e => { st.upper = !st.upper; e.target.classList.toggle('on', st.upper); draw(); };
      [['csT', 'title'], ['csA', 'author'], ['csS', 'subtitle']].forEach(([id, k]) => $('#' + id, s).oninput = e => { st[k] = e.target.value; draw(); });
      $('#csShuffle', s).onclick = () => { const ks = Object.keys(STYLES).filter(k => k !== 'photo' && k !== 'art'); st.style = ks[Math.floor(Math.random() * ks.length)]; st.pal = PALETTES[Math.floor(Math.random() * PALETTES.length)]; st.font = ['serif', 'display', 'sans', 'poster'][Math.floor(Math.random() * 4)]; coverStudio(b, 'design'); };
      $('#csSave', s).onclick = async () => { await draw(); await saveCover(b, cv.toDataURL('image/jpeg', 0.88), 'design'); closeSheet(); toast('New cover saved'); };
      draw(); setTimeout(draw, 900); // redraw once web fonts arrive
    });
  } else if (tab === 'online') {
    sheet(`<h3>Cover Studio</h3>${tabs}
      <div class="row" style="margin-top:6px"><input id="coT" value="${esc(m.title)}" class="grow"><input id="coA" value="${esc(m.author)}" style="max-width:36%" placeholder="Author"></div>
      <button class="btn pri" id="coGo" style="margin-top:8px;width:100%">🔎 Search covers</button><div id="coRes" class="cgrid"></div>
      <p class="small muted">Covers come from Open Library and Google Books. For your personal library only.</p>`, s => {
      bindTabs(s);
      const run = async () => {
        const o = $('#coRes', s); o.innerHTML = '<div class="small muted"><span class="spin"></span> Searching…</div>';
        const res = window.PUSTAK_DEMO ? [] : await searchCovers($('#coT', s).value.trim(), $('#coA', s).value.trim());
        if (!res.length) { o.innerHTML = `<p class="muted small" style="grid-column:1/-1">${window.PUSTAK_DEMO ? 'Online search is not available in this preview; it works in your own copy of the app.' : 'No covers found. Try a shorter title, or remove the author.'}</p>`; return; }
        o.innerHTML = res.slice(0, 24).map((r, i) => `<button data-i="${i}"><img src="${esc(r.thumb)}" loading="lazy" alt=""><span>${esc(r.year || '')} · ${esc(r.src)}</span></button>`).join('');
        $$('[data-i]', o).forEach(x => x.onclick = async () => { x.style.opacity = .5; await useOnlineCover(b, res[+x.dataset.i]); closeSheet(); toast('Cover updated'); });
      };
      $('#coGo', s).onclick = run; if (!window.PUSTAK_DEMO) run();
    });
  } else if (tab === 'ai') {
    sheet(`<h3>Cover Studio</h3>${tabs}
      <p class="small muted">Generates artwork with your Gemini key, then you add the title in Design (Artwork or Blurred photo style).</p>
      <label class="f">Describe the picture <span class="muted">(optional)</span></label><textarea id="aiD" placeholder="e.g. a lone lighthouse at dusk, watercolour, warm orange sky"></textarea>
      <button class="btn pri" id="aiGo" style="margin-top:10px;width:100%">✨ Create artwork</button><div id="aiOut"></div>`, s => {
      bindTabs(s);
      $('#aiGo', s).onclick = async () => {
        const o = $('#aiOut', s); o.innerHTML = '<div class="ai-out"><span class="spin"></span> Painting… (10–30 s)</div>';
        try { st.art = await aiArtwork(b, $('#aiD', s).value.trim()); st.style = 'art'; o.innerHTML = `<img src="${st.art}" style="width:100%;border-radius:12px;margin-top:10px"><button class="btn pri" id="aiUse" style="width:100%;margin-top:10px">Add title in Design →</button>`; $('#aiUse', s).onclick = () => coverStudio(b, 'design'); }
        catch (e) { o.innerHTML = `<div class="ai-out">⚠ ${esc(e.message)}</div>`; }
      };
    });
  } else {
    sheet(`<h3>Cover Studio</h3>${tabs}<div class="list">
      <button id="cmUp">🖼 Upload an image</button>
      <button id="cmRe">↺ Restore the original cover from the file</button>
      <button id="cmAll">⚡ Design covers for all books without one</button></div>`, s => {
      bindTabs(s);
      $('#cmUp', s).onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = async () => { if (i.files[0]) { await saveCover(b, await shrinkToDataURL(i.files[0], 600), 'upload'); closeSheet(); } }; i.click(); };
      $('#cmRe', s).onclick = () => { closeSheet(); restoreCover(b); };
      $('#cmAll', s).onclick = () => { closeSheet(); bulkCovers('design'); };
    });
  }
}
// fix every book that has no real cover
async function bulkCovers(mode) {
  const todo = LIB.books.filter(b => !COVERS[b.id]); if (!todo.length) return toast('Every book already has a cover');
  let n = 0;
  for (const b of todo) {
    toast(`Covers: ${++n}/${todo.length}…`, { ms: 60000 });
    if (mode === 'online' && !window.PUSTAK_DEMO) {
      const m = meta(b); const res = await searchCovers(m.title, m.author);
      const best = res.find(r => normT(r.title) === normT(m.title)) || res[0];
      if (best) { await useOnlineCover(b, best); continue; }
    }
    const cv = document.createElement('canvas'); const ks = ['sun', 'minimal', 'classic', 'geo', 'night', 'band', 'rain', 'bold'];
    await paintCover(cv, { style: ks[hash(b.id) % ks.length], pal: PALETTES[hash(b.id + 'p') % PALETTES.length], font: ['serif', 'display', 'sans'][hash(b.id) % 3], title: meta(b).title, author: meta(b).author, authorCaps: true, square: b.type === 'audio' || !!b.audio });
    await saveCover(b, cv.toDataURL('image/jpeg', 0.88), 'design');
  }
  toast(`Done: ${todo.length} cover${todo.length > 1 ? 's' : ''} updated`);
}
