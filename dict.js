/* Pustak — offline dictionary (WordNet 3.1, Princeton University) + vocabulary builder */
'use strict';
const POSL = { n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb' };
const IRREG = {
  went: 'go', gone: 'go', was: 'be', were: 'be', been: 'be', is: 'be', am: 'be', are: 'be', did: 'do', done: 'do', does: 'do', had: 'have', has: 'have',
  made: 'make', said: 'say', took: 'take', taken: 'take', came: 'come', knew: 'know', known: 'know', thought: 'think', found: 'find', gave: 'give', given: 'give',
  told: 'tell', felt: 'feel', became: 'become', left: 'leave', brought: 'bring', began: 'begin', begun: 'begin', kept: 'keep', held: 'hold', wrote: 'write',
  written: 'write', stood: 'stand', heard: 'hear', meant: 'mean', met: 'meet', paid: 'pay', sat: 'sit', spoke: 'speak', spoken: 'speak', led: 'lead',
  grew: 'grow', grown: 'grow', lost: 'lose', fell: 'fall', fallen: 'fall', sent: 'send', built: 'build', understood: 'understand', drew: 'draw', drawn: 'draw',
  broke: 'break', broken: 'break', spent: 'spend', rose: 'rise', risen: 'rise', drove: 'drive', driven: 'drive', bought: 'buy', wore: 'wear', worn: 'wear',
  chose: 'choose', chosen: 'choose', ate: 'eat', eaten: 'eat', flew: 'fly', flown: 'fly', caught: 'catch', taught: 'teach', fought: 'fight', sought: 'seek',
  slept: 'sleep', wept: 'weep', hid: 'hide', hidden: 'hide', bit: 'bite', bitten: 'bite', threw: 'throw', thrown: 'throw', shook: 'shake', shaken: 'shake',
  forgot: 'forget', forgotten: 'forget', stole: 'steal', stolen: 'steal', swam: 'swim', sang: 'sing', sung: 'sing', rang: 'ring', rung: 'ring', sank: 'sink',
  sunk: 'sink', drank: 'drink', drunk: 'drink', woke: 'wake', woken: 'wake', froze: 'freeze', frozen: 'freeze', tore: 'tear', torn: 'tear', swore: 'swear',
  ran: 'run', saw: 'see', seen: 'see', got: 'get', gotten: 'get', men: 'man', women: 'woman', children: 'child', feet: 'foot', teeth: 'tooth', mice: 'mouse',
  geese: 'goose', people: 'person', better: 'good', best: 'good', worse: 'bad', worst: 'bad', lay: 'lie', lain: 'lie', fled: 'flee', dealt: 'deal', dug: 'dig',
  fed: 'feed', hung: 'hang', laid: 'lay', lit: 'light', meant_: 'mean', shot: 'shoot', shone: 'shine', sold: 'sell', struck: 'strike', swept: 'sweep', won: 'win',
  wound: 'wind', bore: 'bear', borne: 'bear', strove: 'strive', striven: 'strive', thrived: 'thrive', crept: 'creep', knelt: 'kneel', leapt: 'leap', sprang: 'spring'
};
const RULES = [['ies', 'y'], ['ves', 'f'], ['ves', 'fe'], ['sses', 'ss'], ['xes', 'x'], ['zes', 'z'], ['ches', 'ch'], ['shes', 'sh'], ['es', 'e'], ['es', ''], ['s', ''],
['ied', 'y'], ['ed', 'e'], ['ed', ''], ['ying', 'ie'], ['ing', 'e'], ['ing', ''], ['ier', 'y'], ['iest', 'y'], ['er', 'e'], ['er', ''], ['est', 'e'], ['est', ''],
['ily', 'y'], ['ly', ''], ['ness', ''], ['iness', 'y'], ['ment', ''], ['ful', ''], ['fully', 'ful'], ['ably', 'able'], ['ibly', 'ible']];

const DICT = window.DICT = {
  idx: null, shards: {},
  async index() {
    if (!this.idx) { const r = await fetch('dict/index.json'); if (!r.ok) throw new Error('dictionary missing'); this.idx = await r.json(); }
    return this.idx;
  },
  async shard(w) {
    const idx = await this.index(); const k = (w + '_').slice(0, 2).replace(/[^a-z]/g, '_'); const n = idx[k];
    if (n === undefined) return {};
    if (!this.shards[n]) this.shards[n] = fetch('dict/d' + String(n).padStart(2, '0') + '.json').then(r => r.json()).catch(e => { delete this.shards[n]; throw e; });
    return this.shards[n];
  },
  async get(w) { if (!w) return null; const sh = await this.shard(w); return sh[w] || null; },
  clean(t) { return String(t).toLowerCase().replace(/[’']s$/, '').replace(/[“”"‘’'.,!?;:()\[\]{}…—–*_]/g, ' ').replace(/\s+/g, ' ').trim(); },
  // Returns {word, base, senses} or null
  async lookup(text) {
    const w = this.clean(text); if (!w || w.length > 40) return null;
    const tries = [w];
    if (IRREG[w]) tries.push(IRREG[w]);
    if (!w.includes(' ')) {
      for (const [suf, rep] of RULES) if (w.length > suf.length + 2 && w.endsWith(suf)) {
        const stem = w.slice(0, -suf.length) + rep; tries.push(stem);
        if (/(ing|ed|er|est)$/.test(suf) && /([b-df-hj-np-tv-z])\1$/.test(stem)) tries.push(stem.slice(0, -1)); // running → run
      }
    } else tries.push(w.replace(/-/g, ' '), w.split(' ').map(x => IRREG[x] || x).join(' '));
    for (const t of [...new Set(tries)]) { const s = await this.get(t); if (s) return { word: w, base: t, senses: s }; }
    return null;
  }
};

function sensesHTML(senses, max = 99) {
  let last = '';
  return senses.slice(0, max).map(([pos, def, ex, syn]) => {
    const head = pos !== last ? `<div class="dpos">${POSL[pos] || pos}</div>` : ''; last = pos;
    return `${head}<div class="dsense">${esc(def)}${ex ? `<div class="dex">“${esc(ex)}”</div>` : ''}${syn && syn.length ? `<div class="dsyn">≈ ${syn.map(esc).join(', ')}</div>` : ''}</div>`;
  }).join('');
}
function speak(word) {
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(word); u.lang = 'en-US'; u.rate = 0.9; speechSynthesis.speak(u); } catch { }
}
// Sentence around the selection, for the vocabulary list
function contextOf(node, word) {
  try {
    let el = node && (node.nodeType === 3 ? node.parentElement : node);
    while (el && el.textContent.length < 40 && el.parentElement) el = el.parentElement;
    const t = (el ? el.textContent : '').replace(/\s+/g, ' ');
    const i = t.toLowerCase().indexOf(word.toLowerCase()); if (i < 0) return '';
    const s = Math.max(t.lastIndexOf('.', i) + 1, t.lastIndexOf('?', i) + 1, t.lastIndexOf('!', i) + 1, 0);
    let e = t.slice(i).search(/[.?!]/); e = e < 0 ? t.length : i + e + 1;
    return t.slice(s, e).trim().slice(0, 240);
  } catch { return ''; }
}
function saveWord(res, ctx) {
  S.words = S.words || [];
  const ex = S.words.find(x => x.base === res.base);
  if (ex) { if (Date.now() - (ex.at || 0) > 60000) ex.looks = (ex.looks || 1) + 1; ex.at = Date.now(); if (ctx && !ex.ctx) ex.ctx = ctx; saveState(); return ex; }
  const m = R.b ? meta(R.b) : {};
  const w = { id: uid(), word: res.word, base: res.base, pos: res.senses[0][0], def: res.senses[0][1], ctx: ctx || '', bookId: R.b && R.b.id, title: m.title || '', created: Date.now(), at: Date.now(), learned: false, looks: 1 };
  S.words.unshift(w); saveState(); return w;
}

/* full dictionary sheet */
async function defineWord(text, ctx) {
  sheet(`<div id="defOut"><span class="spin"></span> Looking up…</div>`);
  const out = $('#defOut');
  let res = null;
  try { res = await DICT.lookup(text); } catch (e) { console.warn(e); }
  if (res) {
    const w = saveWord(res, ctx);
    out.innerHTML = `<div class="row"><h3 class="grow" style="margin:0;font-size:24px">${esc(res.base)}</h3><button class="ibtn" id="dSay" title="Pronounce">🔊</button></div>
      ${res.base !== res.word ? `<div class="small muted">from “${esc(res.word)}”</div>` : ''}
      <div class="dict" style="margin-top:8px">${sensesHTML(res.senses)}</div>
      ${ctx ? `<div class="small muted" style="margin-top:12px">In the book: <i>${esc(ctx)}</i></div>` : ''}
      <div class="row" style="flex-wrap:wrap;margin-top:14px"><button class="btn sm" id="dHi">हिंदी अर्थ</button><button class="btn sm" id="dAI">✨ Explain in context</button><button class="btn sm" id="dWiki">Wikipedia</button><button class="btn sm" id="dLearn">${w.learned ? '✓ Learned' : '★ In your Words list'}</button></div>
      <div id="dMore"></div><p class="small muted" style="margin-top:14px">Offline dictionary: WordNet 3.1, Princeton University.</p>`;
    $('#dSay').onclick = () => speak(res.base);
    $('#dLearn').onclick = () => { w.learned = !w.learned; w.at = Date.now(); saveState(); $('#dLearn').textContent = w.learned ? '✓ Learned' : '★ In your Words list'; };
  } else {
    out.innerHTML = `<h3 style="margin:0">${esc(text.slice(0, 60))}</h3><p class="muted">Not in the offline dictionary (names, places and rare words often aren't).</p>
      <div class="row" style="flex-wrap:wrap"><button class="btn sm" id="dHi">हिंदी अर्थ</button><button class="btn sm" id="dAI">✨ Explain in context</button><button class="btn sm" id="dWiki">Wikipedia</button></div><div id="dMore"></div>`;
  }
  $('#dAI').onclick = () => aiExplain(text);
  $('#dWiki').onclick = () => wikiInto($('#dMore'), text);
  $('#dHi').onclick = async () => {
    const o = $('#dMore'); o.innerHTML = '<div class="ai-out"><span class="spin"></span></div>';
    try { const r = await aiCall(`Give the Hindi meaning of the English word or phrase "${text}"${ctx ? ` as used in this sentence: "${ctx}"` : ''}. Reply in 3 short lines: Hindi meaning (Devanagari), a simple Hindi explanation, and one example sentence in Hindi.`, { max: 200 }); o.innerHTML = `<div class="ai-out">${md(r)}</div>`; }
    catch (e) { o.innerHTML = `<div class="ai-out">⚠ ${esc(e.message)}</div>`; }
  };
}
async function wikiInto(o, q) {
  o.innerHTML = '<div class="ai-out"><span class="spin"></span></div>';
  try {
    const r = await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(q.trim().slice(0, 80)));
    if (!r.ok) throw 0; const d = await r.json();
    o.innerHTML = `<div class="ai-out">${esc(d.extract)}</div><p><a href="${esc(d.content_urls && d.content_urls.mobile.page)}" target="_blank" rel="noopener">Open in Wikipedia ↗</a></p>`;
  } catch { o.innerHTML = '<div class="ai-out">Wikipedia isn\'t reachable right now (offline, or not available in this preview).</div>'; }
}

/* Words tab (vocabulary builder) */
function renderWords(el) {
  const words = (S.words || []).filter(w => !S.deleted[w.id]);
  const show = words.filter(w => HF.wf === 'all' || (HF.wf === 'learned' ? w.learned : !w.learned));
  el.innerHTML = `<div class="row" style="flex-wrap:wrap;margin-bottom:12px">
      <div class="chips grow" style="padding:0">${[['learning', 'Learning'], ['learned', 'Learned'], ['all', 'All']].map(([k, l]) => `<button class="chip ${HF.wf === k ? 'on' : ''}" data-wf="${k}">${l}</button>`).join('')}</div>
      ${show.length ? '<button class="btn sm pri" id="wCards">🃏 Flashcards</button>' : ''}</div>
    ${show.length ? show.map(w => `<div class="hl word" data-id="${w.id}" style="border-left-color:${w.learned ? 'var(--ok)' : '#8a6cff'}">
      <div class="row"><b class="grow" style="font-size:17px">${esc(w.base)} <span class="small muted" style="font-weight:400">${POSL[w.pos] || ''}</span></b><button class="ibtn" data-say>🔊</button></div>
      <div style="margin-top:4px">${esc(w.def)}</div>${w.ctx ? `<div class="small muted" style="margin-top:6px"><i>“${esc(w.ctx)}”</i></div>` : ''}
      <div class="src">${esc(w.title || '')}${w.looks > 1 ? ` · looked up ${w.looks}×` : ''}</div>
      <div class="acts"><button class="btn sm" data-more>Full meaning</button><button class="btn sm" data-learn>${w.learned ? '↺ Still learning' : '✓ Learned'}</button><button class="btn sm" data-del>🗑</button></div></div>`).join('')
      : '<div class="empty"><b>🔤</b>Words you look up while reading appear here, with the sentence they came from. Practise them with flashcards.</div>'}`;
  $$('[data-wf]', el).forEach(b => b.onclick = () => { HF.wf = b.dataset.wf; renderHighlights(); });
  $$('.word', el).forEach(c => {
    const w = words.find(x => x.id === c.dataset.id);
    $('[data-say]', c).onclick = () => speak(w.base);
    $('[data-more]', c).onclick = () => defineWord(w.base, w.ctx);
    $('[data-learn]', c).onclick = () => { w.learned = !w.learned; w.at = Date.now(); saveState(); renderHighlights(); };
    $('[data-del]', c).onclick = () => { S.words = S.words.filter(x => x.id !== w.id); S.deleted[w.id] = Date.now(); saveState(); renderHighlights(); };
  });
  const wc = $('#wCards', el); if (wc) wc.onclick = () => flashcards(show.slice().sort(() => Math.random() - 0.5));
}
function flashcards(list) {
  let i = 0, flipped = false;
  const draw = () => {
    if (i >= list.length) { sheet(`<h3>🎉 Done!</h3><p class="muted">You went through ${list.length} word${list.length > 1 ? 's' : ''}.</p><button class="btn pri" onclick="closeSheet();renderHighlights()">Close</button>`); return; }
    const w = list[i];
    sheet(`<div class="small muted">${i + 1} / ${list.length}</div>
      <div class="fcard" id="fc"><div style="font-size:30px;font-weight:800">${esc(w.base)}</div>
      ${flipped ? `<div class="small muted" style="margin:4px 0 10px">${POSL[w.pos] || ''}</div><div style="font-size:16px">${esc(w.def)}</div>${w.ctx ? `<div class="small muted" style="margin-top:10px"><i>“${esc(w.ctx)}”</i></div>` : ''}` : `${w.ctx ? `<div class="small muted" style="margin-top:14px"><i>“${esc(w.ctx.replace(new RegExp(w.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '____'))}”</i></div>` : ''}<div class="muted" style="margin-top:18px">Tap to see the meaning</div>`}</div>
      ${flipped ? `<div class="row" style="margin-top:12px"><button class="btn grow" id="fcAgain">↺ Again</button><button class="btn pri grow" id="fcGot">✓ I knew it</button></div>` : ''}`, s => {
      $('#fc', s).onclick = () => { flipped = true; speak(w.base); draw(); };
      if (flipped) {
        $('#fcAgain', s).onclick = () => { list.push(w); i++; flipped = false; draw(); };
        $('#fcGot', s).onclick = () => { w.learned = true; w.at = Date.now(); saveState(); i++; flipped = false; draw(); };
      }
    });
  };
  draw();
}
