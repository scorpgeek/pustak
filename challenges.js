/* Pustak — 🏆 Challenges: daily, weekly and monthly challenges with automatic progress tracking,
   manual check-offs, one free swap per period, points, levels, streaks and a completion history. */
'use strict';
const CH = { tab: 'd' };
const PTS = { d: 10, w: 30, m: 100 };
const PNAME = { d: 'Today', w: 'This week', m: 'This month' };
const PER = { d: 3, w: 3, m: 3 };
function chalState() { S.chal = S.chal || {}; for (const k of ['done', 'pick', 'swap', 'ev']) S.chal[k] = S.chal[k] || {}; S.act = S.act || {}; return S.chal; }
function logEv(type) { const c = chalState(); const l = c.ev[type] = c.ev[type] || []; if (l.length && Date.now() - l[l.length - 1] < 5000) return; l.push(Date.now()); if (c.ev[type].length > 400) c.ev[type] = c.ev[type].slice(-400); saveState(); setTimeout(checkChallenges, 300); }
window.logEv = logEv;

/* ---------- periods ---------- */
function mondayOf(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function periodOf(p, when = new Date()) {
  const d = new Date(when); d.setHours(0, 0, 0, 0);
  if (p === 'd') { const e = new Date(d); e.setDate(e.getDate() + 1); return { key: 'D' + dayKey(d), start: d, end: e }; }
  if (p === 'w') { const s = mondayOf(d), e = new Date(s); e.setDate(e.getDate() + 7); return { key: 'W' + dayKey(s), start: s, end: e }; }
  const s = new Date(d.getFullYear(), d.getMonth(), 1), e = new Date(d.getFullYear(), d.getMonth() + 1, 1); return { key: 'M' + dayKey(s).slice(0, 7), start: s, end: e };
}
function prevPeriod(p, per, n = 1) { const d = new Date(per.start); if (p === 'd') d.setDate(d.getDate() - n); else if (p === 'w') d.setDate(d.getDate() - 7 * n); else d.setMonth(d.getMonth() - n); return periodOf(p, d); }
function daysIn(per) { const out = []; const d = new Date(per.start); while (d < per.end) { out.push(dayKey(d)); d.setDate(d.getDate() + 1); } return out; }
function leftIn(per) {
  const ms = per.end - Date.now(); const h = Math.floor(ms / 3600000);
  return h < 24 ? `${h}h ${Math.floor(ms / 60000) % 60}m left` : `${Math.ceil(ms / 86400000)} days left`;
}

/* ---------- metrics, computed from your own activity ---------- */
function metrics(per) {
  const days = daysIn(per); const s = +per.start, e = +per.end; const inR = t => t >= s && t < e;
  let read = 0, listen = 0, active = 0, am = 0, pm = 0; const books = new Set(); let audioBooks = new Set();
  for (const d of days) {
    const t = dayTotals(d); read += t.read; listen += t.listen; if (t.read + t.listen >= 300) active++;
    const a = S.act[d] || {}; am += a._am || 0; pm += a._pm || 0;
    for (const k in a) if (k[0] !== '_' && a[k] >= 60) { books.add(k); const b = bookById(k); if (b && b.type === 'audio') audioBooks.add(k); }
  }
  const finished = Object.values(S.progress).filter(p => p && p.finished && inR(p.finishedAt || 0)).length;
  const ev = t => ((S.chal.ev || {})[t] || []).filter(inR).length;
  const perfect = p2 => daysIn(per).filter(dk => { const k = 'D' + dk; const ids = S.chal.pick[k]; return ids && ids.length && ids.every(id => S.chal.done[k + '|' + id]); }).length;
  const perfectWeeks = () => { let n = 0; for (let w = mondayOf(per.start); w < per.end; w.setDate(w.getDate() + 7)) { const k = 'W' + dayKey(w); const ids = S.chal.pick[k]; if (ids && ids.length && ids.every(id => S.chal.done[k + '|' + id])) n++; } return n; };
  return {
    min: Math.floor((read + listen) / 60), readMin: Math.floor(read / 60), listenMin: Math.floor(listen / 60), active, books: books.size, audioBooks: audioBooks.size,
    amMin: Math.floor(am / 60), pmMin: Math.floor(pm / 60), finished,
    hl: S.highlights.filter(h => inR(h.created || h.at || 0)).length,
    words: S.words.filter(w => inR(w.created || w.at || 0)).length,
    want: S.want.filter(w => inR(w.at || 0)).length,
    trivia: ev('trivia'), quote: ev('quote'), discover: ev('discover'), find: ev('find'), recap: ev('recap'),
    perfectDays: perfect(), perfectWeeks: perfectWeeks()
  };
}

/* ---------- the challenge pool ---------- */
const G = () => S.settings.goal || 30;
const POOL = [
  // daily
  { id: 'd_goal', p: 'd', ic: '🎯', t: () => `Hit your daily goal: ${G()} minutes of reading or listening`, m: 'min', n: G },
  { id: 'd_read15', p: 'd', ic: '📖', t: () => 'Read for 15 minutes', m: 'readMin', n: () => 15 },
  { id: 'd_listen20', p: 'd', ic: '🎧', t: () => 'Listen to an audiobook for 20 minutes', m: 'listenMin', n: () => 20 },
  { id: 'd_5min', p: 'd', ic: '🔥', t: () => 'Keep the streak: at least 5 minutes today', m: 'min', n: () => 5 },
  { id: 'd_hl2', p: 'd', ic: '🖍️', t: () => 'Highlight 2 lines that stay with you', m: 'hl', n: () => 2 },
  { id: 'd_word', p: 'd', ic: '🔤', t: () => 'Look up and save 1 new word', m: 'words', n: () => 1 },
  { id: 'd_early', p: 'd', ic: '🌅', t: () => 'Read or listen for 10 minutes before 9 am', m: 'amMin', n: () => 10 },
  { id: 'd_night', p: 'd', ic: '🌙', t: () => 'Swap scrolling for 15 minutes of reading after 9 pm', m: 'pmMin', n: () => 15 },
  { id: 'd_two', p: 'd', ic: '📚', t: () => 'Spend time in 2 different books', m: 'books', n: () => 2 },
  { id: 'd_trivia', p: 'd', ic: '🧩', t: () => 'Answer today\'s trivia in Discover', m: 'trivia', n: () => 1, go: 'discover' },
  { id: 'd_quote', p: 'd', ic: '📸', t: () => 'Turn a highlight into a quote post', m: 'quote', n: () => 1, go: 'highlights' },
  { id: 'd_aloud', p: 'd', ic: '🗣️', t: () => 'Read one page out loud', manual: true },
  { id: 'd_tell', p: 'd', ic: '💬', t: () => 'Tell someone one idea from what you\'re reading', manual: true },
  { id: 'd_nophone', p: 'd', ic: '📵', t: () => 'Read for 10 minutes with notifications off', manual: true },
  // weekly
  { id: 'w_time', p: 'w', ic: '⏱️', t: () => `Read or listen for ${Math.round(G() * 5 / 60 * 10) / 10} hours this week`, m: 'min', n: () => G() * 5 },
  { id: 'w_days5', p: 'w', ic: '📅', t: () => 'Read or listen on 5 of 7 days', m: 'active', n: () => 5 },
  { id: 'w_finish', p: 'w', ic: '🏁', t: () => 'Finish a book', m: 'finished', n: () => 1 },
  { id: 'w_hl10', p: 'w', ic: '🖍️', t: () => 'Save 10 highlights', m: 'hl', n: () => 10 },
  { id: 'w_words5', p: 'w', ic: '🔤', t: () => 'Learn 5 new words', m: 'words', n: () => 5 },
  { id: 'w_books3', p: 'w', ic: '📚', t: () => 'Dip into 3 different books', m: 'books', n: () => 3 },
  { id: 'w_listen2h', p: 'w', ic: '🎧', t: () => 'Listen for 2 hours', m: 'listenMin', n: () => 120 },
  { id: 'w_want2', p: 'w', ic: '✨', t: () => 'Add 2 books to Want to read from Discover or For you', m: 'want', n: () => 2, go: 'discover' },
  { id: 'w_perfect3', p: 'w', ic: '⭐', t: () => 'Complete all daily challenges on 3 days', m: 'perfectDays', n: () => 3 },
  { id: 'w_early3', p: 'w', ic: '🌅', t: () => 'Read 30 minutes before 9 am across the week', m: 'amMin', n: () => 30 },
  { id: 'w_wild', p: 'w', ic: '🎲', t: () => 'Start a book from a genre you never read (try Wildcard)', manual: true, go: 'discover' },
  { id: 'w_short', p: 'w', ic: '✂️', t: () => 'Read a short story or a poem you\'ve never read', manual: true },
  { id: 'w_share', p: 'w', ic: '🤝', t: () => 'Recommend a book to a friend', manual: true },
  // monthly
  { id: 'm_finish2', p: 'm', ic: '🏁', t: () => 'Finish 2 books', m: 'finished', n: () => 2 },
  { id: 'm_finish4', p: 'm', ic: '🏆', t: () => 'Finish 4 books', m: 'finished', n: () => 4 },
  { id: 'm_time', p: 'm', ic: '⏱️', t: () => `Spend ${Math.round(G() * 20 / 60)} hours with books this month`, m: 'min', n: () => G() * 20 },
  { id: 'm_days20', p: 'm', ic: '📅', t: () => 'Read or listen on 20 days', m: 'active', n: () => 20 },
  { id: 'm_hl30', p: 'm', ic: '🖍️', t: () => 'Save 30 highlights', m: 'hl', n: () => 30 },
  { id: 'm_words20', p: 'm', ic: '🔤', t: () => 'Learn 20 new words', m: 'words', n: () => 20 },
  { id: 'm_books5', p: 'm', ic: '📚', t: () => 'Spend time in 5 different books', m: 'books', n: () => 5 },
  { id: 'm_weeks2', p: 'm', ic: '⭐', t: () => 'Complete every weekly challenge in 2 weeks', m: 'perfectWeeks', n: () => 2 },
  { id: 'm_audio2', p: 'm', ic: '🎧', t: () => 'Listen to 2 different audiobooks', m: 'audioBooks', n: () => 2 },
  { id: 'm_quotes4', p: 'm', ic: '📸', t: () => 'Make 4 quote posts', m: 'quote', n: () => 4, go: 'highlights' },
  { id: 'm_country', p: 'm', ic: '🌍', t: () => 'Read a book by an author from a country you\'ve never visited', manual: true, go: 'discover' },
  { id: 'm_old', p: 'm', ic: '🕰️', t: () => 'Read a book published before you were born', manual: true },
  { id: 'm_translated', p: 'm', ic: '🈯', t: () => 'Read a translated book (Hindi, Bengali, Japanese…)', manual: true, go: 'find' },
  { id: 'm_reread', p: 'm', ic: '🧸', t: () => 'Re-read a childhood favourite', manual: true },
  { id: 'm_local', p: 'm', ic: '🏙️', t: () => 'Read a book set in your own city or state', manual: true }
];
const byId = id => POOL.find(c => c.id === id);

/* ---------- picking (stable per period, synced across devices) ---------- */
function picks(p, per) {
  const c = chalState(); if (c.pick[per.key]) return c.pick[per.key].filter(byId);
  const pool = POOL.filter(x => x.p === p);
  // at most one manual challenge, and the daily goal always on Mondays… otherwise a seeded shuffle
  let order = shuf(pool, hash(per.key + 'chal'));
  const auto = order.filter(x => !x.manual), man = order.filter(x => x.manual);
  const pick = [...auto.slice(0, PER[p] - 1), man[0]].map(x => x.id);
  if (per.end > Date.now() && per.start <= Date.now()) { c.pick[per.key] = pick; saveState(); }
  return pick;
}
function swapOne(p, id) {
  const per = periodOf(p); const c = chalState(); const cur = picks(p, per);
  if ((c.swap[per.key] || 0) >= 1) return toast('One swap per ' + (p === 'd' ? 'day' : p === 'w' ? 'week' : 'month'));
  const old = byId(id); const cands = POOL.filter(x => x.p === p && !cur.includes(x.id) && !!x.manual === !!old.manual);
  const alt = cands.length ? cands : POOL.filter(x => x.p === p && !cur.includes(x.id)); if (!alt.length) return;
  const nw = alt[Math.floor(Math.random() * alt.length)];
  c.pick[per.key] = cur.map(x => x === id ? nw.id : x); c.swap[per.key] = 1; saveState(); renderChallenges();
}

/* ---------- status ---------- */
function statusOf(ch, per, m) {
  const k = per.key + '|' + ch.id; const doneAt = S.chal.done[k];
  if (ch.manual) return { done: !!doneAt, doneAt, val: doneAt ? 1 : 0, target: 1 };
  const target = ch.n(); const val = Math.min(m[ch.m] || 0, target);
  return { done: !!doneAt || val >= target, doneAt, val, target };
}
function periodStatus(p, per) {
  const m = metrics(per); return picks(p, per).map(id => { const ch = byId(id); return { ch, ...statusOf(ch, per, m) }; });
}
// record completions so history keeps them, and celebrate
function checkChallenges() {
  if (!S.progress) return; const c = chalState(); let fresh = [];
  for (const p of ['d', 'w', 'm']) {
    const per = periodOf(p);
    for (const x of periodStatus(p, per)) if (x.done && !x.doneAt) { c.done[per.key + '|' + x.ch.id] = Date.now(); fresh.push(x.ch); }
  }
  if (fresh.length) {
    saveState();
    toast(`🏆 Challenge complete: ${fresh[0].t()}${fresh.length > 1 ? ` (+${fresh.length - 1} more)` : ''}`, { action: 'See', fn: () => go('challenges') });
    if (window.VIEW === 'challenges' || VIEW === 'challenges') renderChallenges();
  }
}
setInterval(() => { if (!document.hidden) checkChallenges(); }, 60000);
function markDone(p, id) {
  const per = periodOf(p); const k = per.key + '|' + id; const c = chalState();
  if (c.done[k]) delete c.done[k]; else { c.done[k] = Date.now(); toast('🏆 Nice! Challenge done'); }
  saveState(); renderChallenges();
}

/* ---------- record: points, level, streaks ---------- */
function record() {
  const c = chalState(); let pts = 0; const cnt = { d: 0, w: 0, m: 0 };
  for (const k in c.done) { const p = k[0].toLowerCase(); if (PTS[p] && byId(k.split('|')[1])) { pts += PTS[p]; cnt[p]++; } }
  // bonus for clearing a whole period
  for (const k in c.pick) { const ids = c.pick[k]; const p = k[0].toLowerCase(); if (ids.length && ids.every(id => c.done[k + '|' + id])) pts += PTS[p]; }
  const level = Math.floor(Math.sqrt(pts / 50)) + 1; const next = 50 * level * level;
  const perfectStreak = (() => { let n = 0; let per = periodOf('d'); const full = q => { const ids = c.pick[q.key]; return ids && ids.length && ids.every(id => c.done[q.key + '|' + id]); };
    if (!full(per)) per = prevPeriod('d', per); while (full(per)) { n++; per = prevPeriod('d', per); } return n; })();
  const anyStreak = (() => { let n = 0; let per = periodOf('d'); const one = q => Object.keys(c.done).some(k => k.startsWith(q.key + '|'));
    if (!one(per)) per = prevPeriod('d', per); while (one(per)) { n++; per = prevPeriod('d', per); } return n; })();
  return { pts, level, next, cnt, perfectStreak, anyStreak };
}
const LEVELS = ['Page Turner', 'Bookworm', 'Story Seeker', 'Chapter Champion', 'Library Explorer', 'Word Collector', 'Shelf Master', 'Reading Sage', 'Literary Legend'];
function levelName(l) { return LEVELS[Math.min(l - 1, LEVELS.length - 1)]; }

/* ---------- UI ---------- */
function chalCard(x, p) {
  const pct = Math.round(x.val / x.target * 100);
  const valTxt = x.ch.manual ? (x.done ? 'Done' : 'Tick it off when you\'ve done it') : `${fmtVal(x.ch, x.val)} / ${fmtVal(x.ch, x.target)}`;
  return `<div class="card chal ${x.done ? 'done' : ''}">
    <div class="row" style="align-items:flex-start"><div class="cic">${x.done ? '✅' : x.ch.ic}</div>
    <div class="grow"><div style="font-weight:600;line-height:1.35">${esc(x.ch.t())}</div>
    <div class="cbar"><i style="width:${x.done ? 100 : pct}%"></i></div>
    <div class="row small muted" style="margin-top:4px"><span class="grow">${valTxt}${x.ch.manual ? '' : ' · auto-tracked'}</span><span>+${PTS[p]} pts</span></div>
    <div class="row" style="margin-top:6px;gap:6px">${x.ch.manual ? `<button class="btn sm ${x.done ? '' : 'pri'}" data-mark="${x.ch.id}">${x.done ? '↺ Undo' : '✓ Mark done'}</button>` : ''}${x.ch.go && !x.done ? `<button class="btn sm" onclick="go('${x.ch.go}')">Go ›</button>` : ''}${!x.done ? `<button class="btn sm" data-swap="${x.ch.id}" title="Swap for a different challenge">↻ Swap</button>` : ''}</div></div></div></div>`;
}
function fmtVal(ch, v) { return /min|Min/.test(ch.m) ? (v >= 60 && v % 60 === 0 ? v / 60 + 'h' : v >= 90 ? (v / 60).toFixed(1) + 'h' : v + 'm') : v; }
function dots(p, n) {
  let per = periodOf(p); const out = [];
  for (let i = 0; i < n; i++) {
    const ids = S.chal.pick[per.key]; const done = ids ? ids.filter(id => S.chal.done[per.key + '|' + id]).length : null;
    const lbl = p === 'd' ? new Date(per.start).toLocaleDateString(undefined, { weekday: 'narrow' }) : p === 'w' ? new Date(per.start).getDate() + '/' + (new Date(per.start).getMonth() + 1) : new Date(per.start).toLocaleDateString(undefined, { month: 'short' });
    const cls = done == null ? 'none' : done === ids.length ? 'full' : done ? 'part' : 'zero';
    out.unshift(`<div class="hd ${cls}" title="${per.key.slice(1)}: ${done == null ? 'no challenges' : done + '/' + ids.length}"><i>${done == null ? '·' : done === ids.length ? '★' : done}</i><span>${lbl}</span></div>`);
    per = prevPeriod(p, per);
  }
  return `<div class="hdots">${out.join('')}</div>`;
}
function renderChallenges() {
  const el = $('#v-challenges'); if (!el) return; chalState();
  checkChallenges();
  const r = record(); const p = CH.tab; const per = periodOf(p); const st = periodStatus(p, per);
  const sum = q => { const s2 = periodStatus(q, periodOf(q)); return `${s2.filter(x => x.done).length}/${s2.length}`; };
  const prevLevel = 50 * (r.level - 1) * (r.level - 1);
  el.innerHTML = `<div class="row" style="margin-top:8px"><h2 class="grow" style="margin:0">🏆 Challenges</h2></div>
    <div class="card lvl"><div class="row"><div class="grow"><div class="small muted">Level ${r.level}</div><div style="font-size:18px;font-weight:800">${levelName(r.level)}</div></div><div style="text-align:right"><b style="font-size:22px">${r.pts}</b><div class="small muted">points</div></div></div>
      <div class="cbar" style="margin-top:8px"><i style="width:${Math.round((r.pts - prevLevel) / (r.next - prevLevel) * 100)}%"></i></div><div class="small muted" style="margin-top:4px">${r.next - r.pts} points to level ${r.level + 1}</div>
      <div class="cstat"><div><b>🔥 ${r.anyStreak}</b><span>day streak</span></div><div><b>⭐ ${r.perfectStreak}</b><span>perfect days in a row</span></div><div><b>✅ ${r.cnt.d + r.cnt.w + r.cnt.m}</b><span>${r.cnt.d} daily · ${r.cnt.w} weekly · ${r.cnt.m} monthly</span></div></div></div>
    <div class="ctabs">${['d', 'w', 'm'].map(q => `<button class="${q === p ? 'on' : ''}" data-ct="${q}">${PNAME[q]} <span>${sum(q)}</span></button>`).join('')}</div>
    <div class="small muted" style="margin:6px 2px">${leftIn(per)} · finish all ${st.length} for a +${PTS[p]} bonus · one swap per ${p === 'd' ? 'day' : p === 'w' ? 'week' : 'month'}${S.chal.swap[per.key] ? ' (used)' : ''}</div>
    ${st.map(x => chalCard(x, p)).join('')}
    <h3 style="margin-top:22px">Your record</h3>
    <div class="card"><div class="small muted">Last 14 days</div>${dots('d', 14)}<div class="small muted" style="margin-top:12px">Last 8 weeks</div>${dots('w', 8)}<div class="small muted" style="margin-top:12px">Last 6 months</div>${dots('m', 6)}
    <div class="small muted" style="margin-top:10px">★ all done · number = how many done · · = no challenges yet</div></div>
    ${pastList()}
    <p class="small muted" style="margin-top:16px">Progress is tracked automatically from your reading and listening time, finished books, highlights, saved words, quote posts and Discover. Challenges and results sync across your devices with Drive.</p>`;
  $$('[data-ct]', el).forEach(b => b.onclick = () => { CH.tab = b.dataset.ct; renderChallenges(); });
  $$('[data-mark]', el).forEach(b => b.onclick = () => markDone(p, b.dataset.mark));
  $$('[data-swap]', el).forEach(b => b.onclick = () => swapOne(p, b.dataset.swap));
}
function pastList() {
  const rows = [];
  for (const p of ['d', 'w', 'm']) {
    let per = prevPeriod(p, periodOf(p));
    for (let i = 0; i < (p === 'd' ? 7 : p === 'w' ? 4 : 3); i++, per = prevPeriod(p, per)) {
      const ids = S.chal.pick[per.key]; if (!ids) continue;
      const m = metrics(per); const st = ids.map(byId).filter(Boolean).map(ch => ({ ch, ...statusOf(ch, per, m) }));
      rows.push({ p, per, st });
    }
  }
  if (!rows.length) return '';
  const lbl = (p, per) => p === 'd' ? new Date(per.start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : p === 'w' ? 'Week of ' + new Date(per.start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : new Date(per.start).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return `<h3 style="margin-top:22px">Past challenges</h3>${rows.map(({ p, per, st }) => `<details class="card past"><summary><b>${lbl(p, per)}</b> <span class="small muted">· ${st.filter(x => x.done).length}/${st.length} done${st.every(x => x.done) ? ' ⭐' : ''}</span></summary>${st.map(x => `<div class="small" style="margin-top:6px">${x.done ? '✅' : '⬜'} ${esc(x.ch.t())}${x.ch.manual ? '' : ` <span class="muted">(${fmtVal(x.ch, x.val)} / ${fmtVal(x.ch, x.target)})</span>`}</div>`).join('')}</details>`).join('')}`;
}
// compact card for Home and Stats
function chalMini() {
  chalState(); const st = periodStatus('d', periodOf('d')); const wk = periodStatus('w', periodOf('w')); const mo = periodStatus('m', periodOf('m'));
  const n = a => a.filter(x => x.done).length;
  return `<div class="card chalmini" onclick="go('challenges')"><div class="row"><b class="grow">🏆 Today's challenges</b><span class="small muted">week ${n(wk)}/${wk.length} · month ${n(mo)}/${mo.length} ›</span></div>
    ${st.map(x => `<div class="row small" style="margin-top:6px"><span>${x.done ? '✅' : x.ch.ic}</span><span class="grow" style="${x.done ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(x.ch.t())}</span>${x.ch.manual || x.done ? '' : `<span class="muted">${fmtVal(x.ch, x.val)}/${fmtVal(x.ch, x.target)}</span>`}</div>`).join('')}</div>`;
}
window.chalMini = chalMini;

/* ---------- hooks into the rest of the app ---------- */
const _renderViewC = renderView;
window.renderView = function (v) { if (v === 'challenges') return renderChallenges(); return _renderViewC(v); };
const _renderHomeC = renderHome;
window.renderHome = function () {
  _renderHomeC(); if (!LIB.books.length) return; const el = $('#v-home'); const cont = $('.cont', el);
  const box = document.createElement('div'); box.innerHTML = chalMini();
  if (cont) cont.after(box.firstElementChild); else el.prepend(box.firstElementChild);
};
const _renderStatsC = renderStats;
window.renderStats = function () { _renderStatsC(); const el = $('#v-stats'); const h = $('h2', el); const box = document.createElement('div'); box.innerHTML = chalMini(); (h || el.firstChild).after(box.firstElementChild); };
if (typeof cardBlob === 'function') { const _cb = cardBlob; window.cardBlob = async function (...a) { const r = await _cb.apply(this, a); logEv('quote'); return r; }; }
setTimeout(() => {
  // preview only: a few weeks of sample history so the record isn't empty
  if (window.PUSTAK_DEMO) { const c = chalState(); if (!Object.keys(c.pick).some(k => k < periodOf('d').key && k[0] === 'D')) {
    for (const [p, n] of [['d', 13], ['w', 5], ['m', 2]]) { let per = periodOf(p); for (let i = 0; i < n; i++) { per = prevPeriod(p, per); const pool = POOL.filter(x => x.p === p); const o = shuf(pool, hash(per.key + 'chal')); const ids = [...o.filter(x => !x.manual).slice(0, 2), o.find(x => x.manual)].map(x => x.id); c.pick[per.key] = ids; const k = hash(per.key) % 4; ids.forEach((id, j) => { if (j < (p === 'd' ? [3, 2, 3, 1][k] : [3, 2, 1, 3][k])) c.done[per.key + '|' + id] = +per.start + 3600000 * (10 + j); }); } }
    if (VIEW === 'home') renderHome(); } }
  checkChallenges();
}, 2500);
