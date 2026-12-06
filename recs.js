/* Pustak — "For you": recommendations from your shelf, your habits, your highlights, moods, free time,
   books mentioned inside your books, Open Library subjects; plus ratings, Want to read and Not for me */
'use strict';
S.ratings = S.ratings || {}; S.want = S.want || []; S.notFor = S.notFor || {}; S.hours = S.hours || {};
const RECS = { mood: null, mins: null, busy: false };

/* ---------- habits ---------- */
function habits() {
  let read = 0, listen = 0; for (const d in S.stats) { const t = dayTotals(d); read += t.read; listen += t.listen; }
  const hrs = new Array(24).fill(0); for (const dev in S.hours) (S.hours[dev] || []).forEach((v, i) => hrs[i] += v || 0);
  const peak = hrs.indexOf(Math.max(...hrs)); const when = !hrs.some(Boolean) ? '' : peak < 5 ? 'late at night' : peak < 12 ? 'in the morning' : peak < 17 ? 'in the afternoon' : peak < 21 ? 'in the evening' : 'at night';
  const fin = LIB.books.filter(b => (prog(b.id) || {}).finished);
  const engaged = LIB.books.filter(b => b.type !== 'link' || prog(b.id)).map(b => ({ b, score: (S.bt[b.id] || 0) / 600 + S.highlights.filter(h => h.bookId === b.id).length * 2 + ((prog(b.id) || {}).finished ? 6 : (prog(b.id) || {}).pct * 4 || 0) + (S.ratings[b.id] || 0) * 8 }))
    .filter(x => x.score > 0).sort((a, b) => b.score - a.score);
  return { read, listen, listenShare: read + listen ? listen / (read + listen) : 0, when, finished: fin, engaged, authors: [...new Set(engaged.map(x => meta(x.b).author).filter(Boolean))] };
}
function profileText() {
  const h = habits();
  const books = h.engaged.slice(0, 15).map(({ b }) => { const p = prog(b.id) || {}; const r = S.ratings[b.id]; return `- "${meta(b).title}"${meta(b).author ? ' by ' + meta(b).author : ''} (${b.type === 'audio' || b.audio ? 'audiobook' : 'ebook'}, ${p.finished ? 'finished' : Math.round((p.pct || 0) * 100) + '% read'}${r > 0 ? ', LOVED' : r < 0 ? ', disliked' : ''})`; }).join('\n');
  const hl = S.highlights.slice(0, 30).map(x => `- "${x.text.slice(0, 160)}" (${x.title})`).join('\n');
  const unread = LIB.books.filter(b => !prog(b.id)).slice(0, 40).map(b => meta(b).title).join('; ');
  const avoid = [...LIB.books.map(b => meta(b).title), ...S.want.map(w => w.title), ...Object.keys(S.notFor)].slice(0, 120).join('; ');
  return { h, text: `My books (most engaged first):\n${books || '(none yet)'}\n\nLines I highlighted:\n${hl || '(none yet)'}\n\nHabits: ${Math.round(h.listenShare * 100)}% listening vs ${100 - Math.round(h.listenShare * 100)}% reading${h.when ? ', mostly ' + h.when : ''}; finished ${h.finished.length} books.\nUnread books on my shelf: ${unread || '(none)'}\nDo NOT recommend any of these (already have / dismissed): ${avoid}` };
}

const fmtLeft = sec => sec < 60 ? 'under a minute' : fmtDur(sec);
/* ---------- 1) up next from your own shelf (no AI) ---------- */
function upNext() {
  const h = habits(); const now = Date.now(); const out = [];
  for (const b of LIB.books) {
    const p = prog(b.id) || {}; if (p.finished || S.notFor[normT(meta(b).title)]) continue;
    let score = 0; const why = [];
    if (p.pct > 0.03 && now - (p.updated || 0) > 7 * 86400000) { score += 5 + p.pct * 4; why.push(`you're ${Math.round(p.pct * 100)}% in · paused ${Math.round((now - p.updated) / 86400000)} days ago`); }
    else if (p.pct > 0.03) continue; // already in "Continue"
    if (h.authors.includes(meta(b).author) && meta(b).author) { score += 4; why.push('an author you read'); }
    const isAudio = b.type === 'audio' || b.audio;
    if (isAudio && h.listenShare > 0.55) { score += 2; why.push('you mostly listen'); } else if (!isAudio && h.listenShare < 0.45) score += 1;
    const dur = totalDur(b); if (dur && dur < 5 * 3600) { score += 1.5; why.push(`short · ${fmtDur(dur)}`); }
    if (b.type === 'link') score -= 1;
    score += Math.max(0, 2 - (now - Date.parse(b.mod || 0)) / (30 * 86400000)); // recently added
    if (!why.length) why.push('waiting on your shelf');
    out.push({ b, score, why: why.join(' · ') });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 10);
}
// 2) "I have N minutes"
function forMinutes(m) {
  const sec = m * 60; const out = [];
  for (const b of LIB.books) {
    const p = prog(b.id) || {}; if (p.finished || b.type === 'link') continue;
    if (b.type === 'audio') {
      const d = S.durs[b.id] || []; const i = p.track || 0; const left = (d[i] || 0) - (p.time || 0);
      if (left > 0 && left / (p.speed || 1) <= sec * 1.15) out.push({ b, why: `finish this chapter: ${fmtLeft(left / (p.speed || 1))}`, score: 5 + (p.pct || 0) });
      else if (d[i] && p.pct) out.push({ b, why: `~${Math.round(sec / ((d[i] || 1800) / (p.speed || 1)) * 100)}% of the current chapter`, score: 2 });
    } else if (p.pct) out.push({ b, why: `about ${Math.round(sec / 60 * S.settings.wpm / 275)} pages at your speed`, score: 3 + p.pct });
    else if (totalDur(b) && totalDur(b) <= sec * 1.2) out.push({ b, why: `the whole book fits: ${fmtDur(totalDur(b))}`, score: 4 });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 6);
}
// 6) titles mentioned inside your ebooks (italic / cited titles)
async function mentionedTitles(b) {
  const key = 'mentions:' + b.id; if (S.ai[key]) return S.ai[key].x;
  const bk = ePub(await fileBuffer(b.files[0])); await bk.ready; const counts = {};
  for (const it of bk.spine.spineItems) {
    try {
      await it.load(bk.load.bind(bk));
      it.document.querySelectorAll('i, em, cite').forEach(e => {
        const t = e.textContent.replace(/\s+/g, ' ').trim().replace(/[.,;:!?]+$/, '');
        const w = t.split(' '); if (w.length < 2 || w.length > 8 || t.length > 70) return;
        const caps = w.filter(x => /^[A-Z0-9]/.test(x)).length; if (caps < Math.ceil(w.length * 0.6) || /^(I|The|A)$/.test(t)) return;
        counts[t] = (counts[t] || 0) + 1;
      });
      it.unload();
    } catch { }
  }
  bk.destroy();
  const own = new Set(LIB.books.map(x => normT(meta(x).title)));
  const list = Object.entries(counts).filter(([t]) => !own.has(normT(t)) && normT(t) !== normT(meta(b).title)).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([t, n]) => ({ title: t, n }));
  S.ai[key] = { x: list, t: Date.now() }; saveState(); return list;
}
// 7) Open Library subjects (free, no key)
async function subjectRecs() {
  const h = habits(); const seeds = h.engaged.slice(0, 3).map(x => x.b); if (!seeds.length) return [];
  const subj = {};
  for (const b of seeds) {
    try { const j = await (await fetch(`https://openlibrary.org/search.json?title=${encodeURIComponent(meta(b).title)}&author=${encodeURIComponent(meta(b).author || '')}&limit=1&fields=subject`)).json(); ((j.docs[0] || {}).subject || []).slice(0, 8).forEach(s => subj[s] = (subj[s] || 0) + 1); } catch { }
  }
  const top = Object.entries(subj).sort((a, b) => b[1] - a[1]).map(x => x[0]).filter(s => s.length < 40 && !/fiction, general|accessible|large type|reading level/i.test(s)).slice(0, 2);
  const out = [];
  for (const s of top) {
    try {
      const j = await (await fetch(`https://openlibrary.org/subjects/${encodeURIComponent(s.toLowerCase().replace(/\s+/g, '_'))}.json?limit=14`)).json();
      for (const w of j.works || []) out.push({ title: w.title, author: (w.authors || [])[0] ? w.authors[0].name : '', why: `subject: ${s}`, cover: w.cover_id ? `https://covers.openlibrary.org/b/id/${w.cover_id}-M.jpg` : '' });
    } catch { }
  }
  return dedupe(out).slice(0, 12);
}
function dedupe(list) {
  const own = new Set([...LIB.books.map(b => normT(meta(b).title)), ...S.want.map(w => normT(w.title)), ...Object.keys(S.notFor)]); const seen = new Set();
  return list.filter(r => { const k = normT(r.title); if (!k || own.has(k) || seen.has(k)) return false; seen.add(k); return true; });
}

/* ---------- 3/4/5) AI picks: reading DNA, because-you-loved, stretch, quick wins, Hindi, mood ---------- */
async function aiRecs(force) {
  const key = 'recs:' + (RECS.mood || 'all');
  if (!force && S.ai[key] && Date.now() - S.ai[key].t < 7 * 86400000) return S.ai[key].x;
  const { text } = profileText();
  const prompt = `${text}\n\n${RECS.mood ? `Right now I'm in the mood for: ${RECS.mood}.\n` : ''}Act as a brilliant, well-read friend. Recommend real, existing books I don't have. Return ONLY JSON:
{"dna":"2 sentences describing my reading taste, based mostly on my highlights","themes":["3-5 short themes"],"sections":[
 {"title":"Because you loved <one of my books>","items":[...4]},
 {"title":"Stretch yourself","note":"books that challenge or balance my usual views","items":[...3]},
 {"title":"Quick wins","note":"under 5 hours","items":[...3]},
 {"title":"Hidden gems","items":[...3]},
 {"title":"In Hindi / by Indian authors","items":[...3]}]}
Each item: {"title":"","author":"","why":"one specific sentence linking it to MY books or highlights","format":"audiobook|ebook|both","hours":number}.${RECS.mood ? ' Make every section fit the mood.' : ''}`;
  const raw = await aiCall(prompt, { system: 'You are a book recommendation expert. Return only valid JSON, no markdown.', max: 2200 });
  const j = JSON.parse(raw.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
  j.sections = (j.sections || []).map(s => Object.assign(s, { items: dedupe(s.items || []) })).filter(s => s.items.length);
  S.ai[key] = { x: j, t: Date.now() }; saveState(); return j;
}

/* ---------- UI ---------- */
function recTile(r, i, group) {
  const h = hash(r.title) % 360;
  return `<div class="rec" data-g="${group}" data-i="${i}">
    <div class="rc">${r.cover ? `<img src="${esc(r.cover)}" alt="" loading="lazy" onerror="this.remove()">` : ''}<div class="gen" style="background:linear-gradient(150deg,hsl(${h} 50% 36%),hsl(${(h + 50) % 360} 55% 20%))"><div class="t">${esc(r.title)}</div><div class="a">${esc(r.author || '')}</div></div></div>
    <div class="bt">${esc(r.title)}</div><div class="ba">${esc(r.author || '')}</div>${r.why ? `<div class="rw">${esc(r.why)}</div>` : ''}</div>`;
}
const GROUPS = {};
function shelfHTML(title, list, group, note) {
  if (!list || !list.length) return '';
  GROUPS[group] = list;
  return `<h3 style="margin-top:22px">${esc(title)}${note ? ` <span class="small muted" style="font-weight:400">· ${esc(note)}</span>` : ''}</h3><div class="shelf">${list.map((r, i) => recTile(r, i, group)).join('')}</div>`;
}
// real published covers: Open Library first, Google Books as backup; cached on this device
const OCOV = load('pustak.ocov2', {});
async function realCover(title, author, strict) {
  if (!title || window.PUSTAK_DEMO && !window.DEMO_COVERS) return '';
  const k = normT(title) + '|' + normT(author || '').slice(0, 12);
  if (window.DEMO_COVERS) return DEMO_COVERS[normT(title)] || '';
  if (k in OCOV) return OCOV[k];
  if (!navigator.onLine) return '';
  const fold = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const last = fold(String(author || '').trim().split(/[\s,]+/).filter(w => w.length > 1).pop());
  const ok = (t, a) => { const nt = normT(t), want = normT(title); const tm = nt === want || (want.length > 5 && (nt.startsWith(want) || want.startsWith(nt) && nt.length > 5)); return tm && (!strict || !last || (a || []).some(x => fold(x).includes(last))); };
  let url = '';
  try {
    const j = await (await fetch(`https://openlibrary.org/search.json?title=${encodeURIComponent(title)}${author ? '&author=' + encodeURIComponent(author) : ''}&limit=5&fields=title,author_name,cover_i`)).json();
    const d = (j.docs || []).find(d => d.cover_i && ok(d.title, d.author_name)); if (d) url = `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`;
  } catch { }
  if (!url) try {
    const j = await (await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent('intitle:' + title + (author ? ' inauthor:' + author : ''))}&maxResults=5&printType=books`)).json();
    const v = (j.items || []).map(x => x.volumeInfo || {}).find(i => i.imageLinks && ok(i.title, i.authors)); if (v) url = (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail).replace('http:', 'https:').replace('&edge=curl', '');
  } catch { }
  OCOV[k] = url; store('pustak.ocov2', OCOV); return url;
}
window.realCover = realCover;
// fill any tile/card that is still showing a designed placeholder
async function recCovers(root) {
  for (const el of $$('.rec, [data-ct]', root)) {
    let r = el.dataset.ct ? { title: el.dataset.ct, author: el.dataset.ca || '' } : GROUPS[el.dataset.g] && GROUPS[el.dataset.g][+el.dataset.i];
    if (!r || $('img', el)) continue;
    const u = r.cover || await realCover(r.title, r.author); if (!u) continue; r.cover = u;
    const box = $('.rc', el) || el; box.insertAdjacentHTML('afterbegin', `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1">`);
  }
}
function bindRecs(root) {
  recCovers(root);
  $$('.rec', root).forEach(el => el.onclick = () => recSheet(GROUPS[el.dataset.g][+el.dataset.i]));
  $$('.book', root).forEach(el => { el.onclick = () => openBook(bookById(el.dataset.id)); el.oncontextmenu = e => { e.preventDefault(); bookSheet(bookById(el.dataset.id)); }; });
}
function ownTile(x) { return bookTile(x.b).replace('<div class="bt">', `<div class="rw" style="margin-top:6px;color:var(--ac2)">${esc(x.why)}</div><div class="bt">`); }
function findLinks(r) {
  const q = encodeURIComponent(`${r.title} ${r.author || ''}`.trim());
  return [['Google Play', `https://play.google.com/store/search?q=${q}&c=books`], ['Kindle', `https://www.amazon.in/s?k=${q}&i=digital-text`], ['Audible', `https://www.audible.in/search?keywords=${q}`], ['Libro.fm (DRM-free audio)', `https://libro.fm/search?q=${q}`], ['Open Library', `https://openlibrary.org/search?q=${q}`], ['Free classics (Gutenberg)', `https://www.gutenberg.org/ebooks/search/?query=${q}`]];
}
function recSheet(r) {
  const wanted = S.want.some(w => normT(w.title) === normT(r.title));
  sheet(`<h3 style="margin-bottom:2px">${esc(r.title)}</h3><div class="muted">${esc(r.author || '')}${r.hours ? ` · ~${r.hours} h` : ''}${r.format ? ` · ${esc(r.format)}` : ''}</div>
    ${r.why ? `<div class="ai-out" style="margin-top:10px">${esc(r.why)}</div>` : ''}
    <div class="row" style="flex-wrap:wrap;margin-top:12px"><button class="btn ${wanted ? '' : 'pri'}" id="rWant">${wanted ? '✓ On your list' : '＋ Want to read'}</button><button class="btn" id="rNo">🙅 Not for me</button><button class="btn" id="rMore">✨ Tell me more</button></div>
    <label class="f">Find it</label><div class="opt">${findLinks(r).map(([n, u]) => `<a class="chip" href="${u}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">${n} ↗</a>`).join('')}</div>
    <div id="rOut"></div>`, s => {
    $('#rWant', s).onclick = () => { if (!wanted) { S.want.unshift({ title: r.title, author: r.author || '', why: r.why || '', at: Date.now() }); saveState(); toast('Added to Want to read'); } closeSheet(); renderRecs(); };
    $('#rNo', s).onclick = () => { S.notFor[normT(r.title)] = Date.now(); saveState(); closeSheet(); renderRecs(); toast("Got it, you won't see that again"); };
    $('#rMore', s).onclick = async () => { const o = $('#rOut', s); o.innerHTML = '<div class="ai-out"><span class="spin"></span></div>'; try { const t = await aiCall(`Tell me about the book "${r.title}"${r.author ? ' by ' + r.author : ''} without spoilers: what it's about, why people love it, who it's NOT for, and its length. Then say in one line whether it suits someone whose favourite books are: ${habits().engaged.slice(0, 5).map(x => meta(x.b).title).join(', ')}.`, { system: SYS, max: 600 }); o.innerHTML = `<div class="ai-out">${md(t)}</div>`; } catch (e) { o.innerHTML = `<div class="ai-out">⚠ ${esc(e.message)}</div>`; } };
  });
}
function rateRow() {
  const un = habits().finished.filter(b => S.ratings[b.id] === undefined).slice(0, 6); if (!un.length) return '';
  return `<div class="card" style="margin-top:14px"><b>Rate what you finished</b><div class="small muted">Your 👍 and 👎 tune every recommendation.</div>
    ${un.map(b => `<div class="row" style="margin-top:8px"><span class="grow">${esc(meta(b).title)}</span><button class="btn sm" data-rate="${esc(b.id)}" data-v="1">👍</button><button class="btn sm" data-rate="${esc(b.id)}" data-v="-1">👎</button></div>`).join('')}</div>`;
}
async function renderRecs() {
  const el = $('#v-recs'); if (!el) return;
  const h = habits(); const ai = S.ai['recs:' + (RECS.mood || 'all')];
  const moods = ['Inspired', 'Calm & cosy', 'Gripping story', 'Learn something', 'Funny', 'Short & sweet', 'Hindi', 'Indian authors'];
  const dna = ai && ai.x.dna ? `<div class="card dna"><div class="small muted">Your reading DNA</div><div style="margin:6px 0">${esc(ai.x.dna)}</div><div class="opt" style="margin:0">${(ai.x.themes || []).map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div></div>`
    : `<div class="card dna"><div class="small muted">Your reading habits</div><div style="margin-top:6px">${h.finished.length} finished · ${Math.round(h.listenShare * 100)}% listening${h.when ? ' · mostly ' + h.when : ''}${h.authors.length ? ' · favourite: ' + esc(h.authors[0]) : ''}</div></div>`;
  el.innerHTML = `<div class="row" style="margin-top:6px"><button class="ibtn" onclick="go('home')">←</button><h2 class="grow" style="margin:0">✨ For you</h2><button class="btn sm" id="rcRef">↻ Refresh</button></div>
    ${dna}
    <label class="f">In the mood for…</label><div class="chips">${moods.map(m => `<button class="chip ${RECS.mood === m ? 'on' : ''}" data-mood="${m}">${m}</button>`).join('')}</div>
    <label class="f">I have…</label><div class="chips">${[10, 20, 45, 90].map(m => `<button class="chip ${RECS.mins === m ? 'on' : ''}" data-min="${m}">${m} min</button>`).join('')}</div>
    <div id="rcMin"></div>
    ${rateRow()}
    ${(() => { const u = upNext(); return u.length ? `<h3 style="margin-top:22px">Up next from your shelf</h3><div class="shelf">${u.map(ownTile).join('')}</div>` : ''; })()}
    <div id="rcAI">${ai ? ai.x.sections.map((s, i) => shelfHTML(s.title, dedupe(s.items), 'ai' + i, s.note)).join('') : CFG.aiKey || window.PUSTAK_DEMO ? '<div class="card" style="margin-top:18px"><span class="spin"></span> Asking AI for picks based on your books and highlights…</div>' : '<div class="card" style="margin-top:18px">Add a free Gemini key in Settings → AI to get picks based on your highlights and taste. The sections below work without it.</div>'}</div>
    <div id="rcSubj"></div><div id="rcMent"></div>
    ${S.want.length ? shelfHTML('Want to read', S.want, 'want') : ''}
    <p class="small muted" style="margin-top:20px">${window.PUSTAK_DEMO ? 'Preview: AI picks here are samples. ' : ''}Tap a pick to save it, dismiss it, or find where to get it.</p>`;
  bindRecs(el);
  $$('[data-mood]', el).forEach(b => b.onclick = () => { RECS.mood = RECS.mood === b.dataset.mood ? null : b.dataset.mood; renderRecs(); });
  $$('[data-min]', el).forEach(b => b.onclick = () => { RECS.mins = RECS.mins === +b.dataset.min ? null : +b.dataset.min; renderRecs(); });
  $$('[data-rate]', el).forEach(b => b.onclick = () => { S.ratings[b.dataset.rate] = +b.dataset.v; saveState(); renderRecs(); });
  $('#rcRef', el).onclick = () => { delete S.ai['recs:' + (RECS.mood || 'all')]; renderRecs(); };
  if (RECS.mins) { const f = forMinutes(RECS.mins); $('#rcMin', el).innerHTML = f.length ? `<div class="shelf" style="margin-top:8px">${f.map(ownTile).join('')}</div>` : '<p class="small muted">Nothing in progress fits that exactly. Try a short audiobook chapter.</p>'; bindRecs($('#rcMin', el)); }
  if (!ai && (CFG.aiKey || window.PUSTAK_DEMO)) aiRecs().then(() => { if (VIEW === 'recs') renderRecs(); renderHomeRecs(); }).catch(e => { const o = $('#rcAI'); if (o) o.innerHTML = `<div class="card" style="margin-top:18px">⚠ AI picks failed: ${esc(e.message)}</div>`; });
  if (!window.PUSTAK_DEMO) subjectRecs().then(list => { const o = $('#rcSubj'); if (o && list.length) { o.innerHTML = shelfHTML('Similar by subject', dedupe(list), 'subj', 'from Open Library'); bindRecs(o); } }).catch(() => { });
  const src = h.engaged.map(x => x.b).find(b => b.type === 'epub');
  if (src) mentionedTitles(src).then(list => { const o = $('#rcMent'); if (o && list.length) { o.innerHTML = shelfHTML(`Mentioned in ${meta(src).title}`, dedupe(list.map(x => ({ title: x.title, author: '', why: `cited ${x.n}× in ${meta(src).title}` }))), 'ment', 'titles the author refers to'); bindRecs(o); } }).catch(() => { });
}
// a small "For you" shelf on Home
function renderHomeRecs() {
  const box = $('#homeRecs'); if (!box) return;
  const ai = S.ai['recs:all']; const picks = ai ? dedupe(ai.x.sections.flatMap(s => dedupe(s.items).slice(0, 2))).slice(0, 8) : [];
  const own = upNext().slice(0, 3);
  box.innerHTML = `<div class="row" style="margin-top:22px"><h2 class="grow" style="margin:0">✨ For you</h2><button class="btn sm" onclick="go('discover')">Discover ›</button></div>
    ${picks.length || own.length ? `<div class="shelf" style="margin-top:10px">${own.map(ownTile).join('')}${picks.map((r, i) => recTile(r, i, 'home')).join('')}</div>` : `<div class="card" style="margin-top:10px">Get picks based on your books, highlights and mood. <button class="btn sm pri" onclick="go('recs')">Show me</button></div>`}`;
  GROUPS.home = picks; bindRecs(box);
}
const _renderHome = renderHome;
window.renderHome = function () {
  _renderHome(); const el = $('#v-home'); if (!LIB.books.length) return;
  const anchor = $('h2:nth-of-type(2)', el) || null; const div = document.createElement('div'); div.id = 'homeRecs';
  const streakRow = el.querySelector('.row'); if (streakRow) streakRow.after(div); else el.prepend(div);
  renderHomeRecs();
};
const _renderView = renderView;
window.renderView = function (v) { if (v === 'recs') return renderRecs(); return _renderView(v); };
