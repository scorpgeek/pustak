/* Pustak — Find: search legal, free sources (public domain & openly licensed) and add books straight to the library.
   Sources: Project Gutenberg (via Gutendex), Open Library / Internet Archive public-domain books,
   Digital Library of India (Internet Archive), LibriVox audiobooks (Internet Archive). */
'use strict';
const F = { q: '', lang: '', kind: 'all', results: [], busy: false, note: '' };
const SRC = { gut: 'Project Gutenberg', ol: 'Open Library', dli: 'Digital Library of India', lv: 'LibriVox' };
const LANG_IA = { en: 'English', hi: 'Hindi' }, LANG_OL = { en: 'eng', hi: 'hin' };
const enc = encodeURIComponent;

async function getJSON(u) { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.json(); }
function flipName(n) { const m = /^([^,]+),\s*(.+)$/.exec(n || ''); return m ? `${m[2]} ${m[1]}`.replace(/\s*\(.*?\)\s*/g, ' ').trim() : (n || ''); }

async function srcGutenberg(q, lang, popular) {
  const j = await getJSON(`https://gutendex.com/books/?${q ? 'search=' + enc(q) + '&' : ''}${lang ? 'languages=' + lang + '&' : ''}${popular || ''}`);
  return (j.results || []).slice(0, 24).map(b => {
    const fm = b.formats || {}; const fmts = [];
    const ep = fm['application/epub+zip']; if (ep) fmts.push({ type: 'epub', url: ep.replace(/^http:/, 'https:') });
    const pdf = Object.keys(fm).find(k => k.startsWith('application/pdf')); if (pdf) fmts.push({ type: 'pdf', url: fm[pdf] });
    return { src: 'gut', kind: 'ebook', title: b.title.replace(/\s*\$.*$/, ''), author: flipName((b.authors[0] || {}).name), year: '', lang: (b.languages || []).join(', '), cover: fm['image/jpeg'] || '', fmts, page: `https://www.gutenberg.org/ebooks/${b.id}`, pop: b.download_count || 0 };
  }).filter(x => x.fmts.length);
}
async function srcOpenLibrary(q, lang) {
  const j = await getJSON(`https://openlibrary.org/search.json?q=${enc(q)}&ebook_access=public&has_fulltext=true&limit=20&fields=key,title,author_name,first_publish_year,cover_i,ia${lang ? '&language=' + LANG_OL[lang] : ''}`);
  return (j.docs || []).filter(d => d.ia && d.ia.length).map(d => ({ src: 'ol', kind: 'ebook', title: d.title, author: (d.author_name || [])[0] || '', year: d.first_publish_year || '', cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '', ia: d.ia[0], fmts: null, page: `https://openlibrary.org${d.key}` }));
}
async function srcIA(q, coll, mt, lang, sort = 'downloads desc') {
  const qq = `${q ? '(' + q + ') AND ' : ''}collection:(${coll}) AND mediatype:(${mt})${lang ? ' AND language:(' + LANG_IA[lang] + ')' : ''} AND NOT collection:(inlibrary OR printdisabled OR lendinglibrary)`;
  const j = await getJSON(`https://archive.org/advancedsearch.php?q=${enc(qq)}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&fl[]=language&fl[]=downloads&rows=20&sort[]=${enc(sort)}&output=json`);
  return ((j.response || {}).docs || []).map(d => ({ src: coll === 'librivoxaudio' ? 'lv' : 'dli', kind: mt === 'audio' ? 'audio' : 'ebook', title: String(d.title || '').replace(/\s*\(version.*?\)/i, ''), author: [].concat(d.creator || '')[0].replace(/^LibriVox Volunteers$/, ''), year: d.year || '', lang: [].concat(d.language || '').join(', '), cover: `https://archive.org/services/img/${d.identifier}`, ia: d.identifier, fmts: null, page: `https://archive.org/details/${d.identifier}`, pop: d.downloads || 0 }));
}
// list the downloadable files of an Internet Archive item (skips lending-only / restricted items)
async function iaFormats(it) {
  if (it.fmts) return it.fmts;
  const j = await getJSON(`https://archive.org/metadata/${enc(it.ia)}`);
  if (!j.files || (j.metadata && (j.metadata['access-restricted-item'] === 'true' || j.metadata['access-restricted-item'] === true))) { it.fmts = []; return it.fmts; }
  const dl = n => `https://archive.org/download/${enc(it.ia)}/${n.split('/').map(enc).join('/')}`; const fmts = [];
  if (it.kind === 'audio') {
    const mp3 = j.files.filter(f => /_64kb\.mp3$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const list = mp3.length ? mp3 : j.files.filter(f => /\.mp3$/i.test(f.name) && f.source === 'original');
    if (list.length) fmts.push({ type: 'mp3', files: list.map(f => ({ name: f.name.split('/').pop(), url: dl(f.name), size: +f.size || 0 })), size: list.reduce((a, f) => a + (+f.size || 0), 0) });
  } else {
    const ep = j.files.find(f => /\.epub$/i.test(f.name) && !/_encrypted/i.test(f.name)); if (ep) fmts.push({ type: 'epub', url: dl(ep.name), size: +ep.size || 0 });
    const pdfs = j.files.filter(f => /\.pdf$/i.test(f.name) && !/_encrypted/i.test(f.name)).sort((a, b) => (+a.size || 0) - (+b.size || 0));
    const pdf = pdfs.find(f => /text pdf/i.test(f.format || '')) || pdfs[0]; if (pdf) fmts.push({ type: 'pdf', url: dl(pdf.name), size: +pdf.size || 0 });
  }
  it.fmts = fmts; return fmts;
}

/* ---------- searching ---------- */
async function findSearch(mode) {
  F.busy = true; F.results = []; F.errors = 0; renderFind();
  const q = F.q.trim(); const L = F.lang; const jobs = [];
  if (window.PUSTAK_DEMO) { await sleep(700); F.results = demoFind(q); F.busy = false; return renderFind(); }
  const want = k => F.kind === 'all' || F.kind === k;
  if (mode === 'popular') { jobs.push(srcGutenberg('', L, 'sort=popular')); if (want('audio')) jobs.push(srcIA('', 'librivoxaudio', 'audio', L)); }
  else if (mode === 'hindi') { jobs.push(srcIA('', 'digitallibraryindia', 'texts', 'hi')); jobs.push(srcGutenberg('', 'hi')); jobs.push(srcIA('', 'librivoxaudio', 'audio', 'hi')); }
  else if (mode === 'audio') jobs.push(srcIA(q, 'librivoxaudio', 'audio', L));
  else if (mode === 'stories') jobs.push(srcGutenberg('', L, 'topic=short%20stories'));
  else {
    if (!q) { F.busy = false; return renderFind(); }
    if (want('ebook')) { jobs.push(srcGutenberg(q, L)); jobs.push(srcOpenLibrary(q, L)); jobs.push(srcIA(q, 'digitallibraryindia', 'texts', L)); }
    if (want('audio')) jobs.push(srcIA(q, 'librivoxaudio', 'audio', L));
  }
  const res = await Promise.allSettled(jobs);
  const all = []; res.forEach(r => r.status === 'fulfilled' ? all.push(...r.value) : F.errors++);
  const seen = new Set(); F.results = all.filter(x => { const k = x.kind + '|' + normT(x.title) + '|' + normT(x.author).slice(0, 8); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (b.kind === F.kind) - (a.kind === F.kind) || (q ? (normT(b.title).includes(normT(q))) - (normT(a.title).includes(normT(q))) : 0) || (b.pop || 0) - (a.pop || 0));
  F.busy = false; renderFind();
}

/* ---------- adding to the library ---------- */
async function fetchFile(url, name, onPct) {
  const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
  const total = +r.headers.get('content-length') || 0;
  if (!r.body || !total) return new File([await r.blob()], name, { type: mimeOf(name) });
  const rd = r.body.getReader(); const parts = []; let got = 0;
  for (; ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onPct(got / total); }
  return new File(parts, name, { type: mimeOf(name) });
}
async function addFree(it, f, btn) {
  if (window.PUSTAK_DEMO) return toast('Downloading works in your own copy of the app (the preview cannot reach other websites).', { ms: 4000 });
  const say = t => { if (btn) btn.textContent = t; };
  const safe = cleanName(`${it.title}${it.author ? ' - ' + it.author : ''}`);
  try {
    const entries = [];
    if (f.type === 'mp3') {
      const folder = cleanName(`${it.author ? it.author + ' - ' : ''}${it.title}`); let done = 0; const tot = f.size || 1;
      for (const x of f.files) { const file = await fetchFile(x.url, x.name, p => say(`⬇ ${Math.round((done + p * (x.size || 0)) / tot * 100)}%`)); done += x.size || file.size; entries.push({ path: `${folder}/${x.name}`, file }); }
      try { const c = await fetch(it.cover); if (c.ok) entries.push({ path: `${folder}/cover.jpg`, file: new File([await c.blob()], 'cover.jpg', { type: 'image/jpeg' }) }); } catch { }
    } else {
      const file = await fetchFile(f.url, `${safe}.${f.type}`, p => say(`⬇ ${Math.round(p * 100)}%`)); entries.push({ path: file.name, file });
    }
    say('✓ Downloaded'); importFiles(entries);
  } catch (e) {
    console.warn('download', e); say('↗ Opened');
    window.open(f.type === 'mp3' ? it.page : f.url, '_blank', 'noopener');
    toast('That site did not allow a direct download into the app. It opened in a new tab: save the file, then tap ＋ Add books.', { ms: 6500 });
  }
}

/* ---------- UI ---------- */
const FIND_LINKS = [
  ['Standard Ebooks', q => `https://standardebooks.org/ebooks?query=${enc(q)}`, 'Beautifully formatted classics'],
  ['Wikisource हिंदी', q => `https://hi.wikisource.org/w/index.php?search=${enc(q)}`, 'Hindi public-domain texts'],
  ['StoryWeaver', q => `https://storyweaver.org.in/en/search?query=${enc(q)}`, 'Free illustrated kids\' books, Hindi & English'],
  ['National Digital Library of India', q => `https://ndl.iitkgp.ac.in/se_result?q=${enc(q)}`, 'Indian academic & public resources'],
  ['Google Books (free)', q => `https://www.google.com/search?tbm=bks&tbs=bkv:f&q=${enc(q)}`, 'Free full-view books'],
  ['Smashwords (free)', q => `https://www.smashwords.com/books/search?query=${enc(q)}&price=0`, 'Indie authors who give books away']
];
function fmtSize(b) { return !b ? '' : b > 1048576 ? (b / 1048576).toFixed(b > 1e8 ? 0 : 1) + ' MB' : Math.round(b / 1024) + ' KB'; }
function renderFind() {
  const el = $('#v-find'); if (!el) return;
  const chip = (k, v, l) => `<button class="chip ${F[k] === v ? 'on' : ''}" data-fk="${k}" data-fv="${v}">${l}</button>`;
  const q = F.q.trim();
  el.innerHTML = `<h2>Find free books</h2>
    <form id="fForm" class="row"><input id="fQ" class="grow" placeholder="Title, author or topic…" value="${esc(F.q)}" enterkeyhint="search"><button class="btn pri">Search</button></form>
    <div class="chips" style="margin-top:10px">${chip('kind', 'all', 'All')}${chip('kind', 'ebook', '📖 Ebooks')}${chip('kind', 'audio', '🎧 Audiobooks')}<span style="width:10px"></span>${chip('lang', '', 'Any language')}${chip('lang', 'en', 'English')}${chip('lang', 'hi', 'हिंदी')}</div>
    ${!q && !F.results.length && !F.busy ? `<label class="f">Explore</label><div class="opt">
      <button class="chip" data-ex="popular">⭐ Most-read classics</button><button class="chip" data-ex="hindi">🇮🇳 Hindi books</button><button class="chip" data-ex="audio">🎧 LibriVox audiobooks</button><button class="chip" data-ex="stories">📚 Short stories</button></div>` : ''}
    <div id="fRes">${F.busy ? '<div class="card" style="margin-top:14px"><span class="spin"></span> Searching Gutenberg, Open Library, Digital Library of India and LibriVox…</div>'
      : F.results.length ? `<div class="small muted" style="margin:12px 0 6px">${F.results.length} free books${F.errors ? ` · ${F.errors} source${F.errors > 1 ? 's' : ''} didn't answer` : ''}</div>` + F.results.map((it, i) => findCard(it, i)).join('')
        : q ? `<div class="card" style="margin-top:14px">No free copies found${F.errors ? ' (some sources were unreachable)' : ''}. Newer books are usually still under copyright. Try the links below, or the original title or author spelling.</div>` : ''}</div>
    <label class="f" style="margin-top:20px">More free libraries${q ? ` for "${esc(q)}"` : ''}</label>
    <div class="list">${FIND_LINKS.map(([n, u, d]) => `<a href="${u(q)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><div class="li"><div class="grow"><div>${n} ↗</div><div class="small muted">${d}</div></div></div></a>`).join('')}</div>
    <p class="small muted" style="margin-top:14px">Pustak only searches legal sources: public-domain and openly licensed books. Copyright in India generally lasts 60 years after the author's death, so most free books are older classics.</p>`;
  $('#fForm', el).onsubmit = e => { e.preventDefault(); F.q = $('#fQ', el).value; findSearch(); };
  $$('[data-fk]', el).forEach(b => b.onclick = () => { F[b.dataset.fk] = b.dataset.fv; if (F.q.trim()) findSearch(); else renderFind(); });
  $$('[data-ex]', el).forEach(b => b.onclick = () => findSearch(b.dataset.ex));
  $$('.frcard', el).forEach(c => bindFindCard(c, F.results[+c.dataset.i]));
}
function findCard(it, i) {
  const h = hash(it.title) % 360; const own = LIB.books.some(b => normT(meta(b).title) === normT(it.title));
  return `<div class="card frcard" data-i="${i}" style="margin-bottom:10px;display:flex;gap:12px;padding:10px">
    <div style="width:64px;flex:none"><div class="cover" style="aspect-ratio:${it.kind === 'audio' ? '1' : '2/3'};border-radius:8px">${it.cover ? `<img src="${esc(it.cover)}" alt="" loading="lazy" onerror="this.remove()" style="position:absolute;inset:0;z-index:1">` : ''}<div class="gen" style="padding:6px;background:linear-gradient(150deg,hsl(${h} 50% 36%),hsl(${(h + 50) % 360} 55% 20%))"><div class="t" style="font-size:9px">${esc(it.title)}</div></div></div></div>
    <div class="grow" style="min-width:0"><div style="font-weight:700;line-height:1.25">${esc(it.title)}</div>
      <div class="small muted">${esc(it.author || 'Unknown author')}${it.year ? ' · ' + esc(it.year) : ''}${it.lang ? ' · ' + esc(it.lang) : ''}</div>
      <div class="small" style="color:var(--ac2);margin-top:2px">${it.kind === 'audio' ? '🎧 ' : '📖 '}${SRC[it.src]}${own ? ' · <span class="muted">already in your library</span>' : ''}</div>
      <div class="ff opt" style="margin:8px 0 0">${it.fmts ? fmtButtons(it) : '<button class="btn sm" data-load>Show downloads</button>'}<a class="btn sm" href="${esc(it.page)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">Details ↗</a></div></div></div>`;
}
function fmtButtons(it) {
  if (!it.fmts.length) return '<span class="small muted">No free download (borrow-only or restricted)</span>';
  return it.fmts.map((f, j) => `<button class="btn sm pri" data-add="${j}">＋ ${f.type === 'mp3' ? 'Audiobook' : f.type.toUpperCase()}${f.size ? ' · ' + fmtSize(f.size) : ''}</button>${f.url ? `<a class="btn sm" href="${esc(f.url)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit" title="Direct download">⬇</a>` : ''}`).join('');
}
function bindFindCard(c, it) {
  const bindAdds = () => $$('[data-add]', c).forEach(b => b.onclick = () => addFree(it, it.fmts[+b.dataset.add], b));
  const ld = $('[data-load]', c);
  if (ld) ld.onclick = async () => {
    ld.innerHTML = '<span class="spin" style="width:12px;height:12px;border-width:2px"></span>';
    try { await iaFormats(it); } catch { it.fmts = []; }
    const box = $('.ff', c); box.innerHTML = fmtButtons(it) + `<a class="btn sm" href="${esc(it.page)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">Details ↗</a>`; bindAdds();
  };
  bindAdds();
}
function demoFind(q) {
  const s = (src, kind, title, author, year, lang, fmts) => ({ src, kind, title, author, year, lang, cover: '', fmts, page: 'https://www.gutenberg.org/' });
  const list = [
    s('gut', 'ebook', 'Pride and Prejudice', 'Jane Austen', '1813', 'en', [{ type: 'epub', url: '#', size: 750000 }]),
    s('gut', 'ebook', 'Meditations', 'Marcus Aurelius', '', 'en', [{ type: 'epub', url: '#', size: 400000 }]),
    s('gut', 'ebook', 'The Art of War', 'Sun Tzu', '', 'en', [{ type: 'epub', url: '#', size: 300000 }]),
    s('dli', 'ebook', 'Godaan', 'Premchand', '1936', 'Hindi', [{ type: 'pdf', url: '#', size: 14e6 }]),
    s('dli', 'ebook', 'Gitanjali', 'Rabindranath Tagore', '1912', 'en', [{ type: 'pdf', url: '#', size: 3e6 }]),
    s('lv', 'audio', 'The Jungle Book', 'Rudyard Kipling', '', 'English', [{ type: 'mp3', files: [], size: 190e6 }]),
    s('lv', 'audio', 'Siddhartha', 'Hermann Hesse', '', 'English', [{ type: 'mp3', files: [], size: 150e6 }]),
    s('ol', 'ebook', 'The Panchatantra', 'Vishnu Sharma (tr. Arthur W. Ryder)', '1925', 'en', [])
  ];
  const k = normT(q);
  return list.filter(x => (!k || normT(x.title + x.author).includes(k) || k.length < 3) && (F.kind === 'all' || x.kind === F.kind) && (!F.lang || (F.lang === 'hi') === /hi/i.test(x.lang)));
}
const _renderViewF = renderView;
window.renderView = function (v) { if (v === 'find') return renderFind(); return _renderViewF(v); };
