/* Pustak — AI features, quote card maker, Quotes tab */
'use strict';

/* ---------- AI call ---------- */
// Gemini model names look like "gemini-2.5-flash". Tidy what was typed in Settings ("Gemini 2.5 Flash", "models/gemini-2.5-flash", stray spaces).
const GEMINI_DEFAULT = 'gemini-2.5-flash';
const GEMINI_FALLBACKS = ['gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-2.5-flash-lite'];
function geminiModel(m) {
  const x = String(m || '').trim().toLowerCase().replace(/^.*models\//, '').replace(/\s+/g, '-').replace(/[^a-z0-9.\-]/g, '');
  return /^gemini-[a-z0-9.\-]+$/.test(x) ? x : GEMINI_DEFAULT;
}
// one place for every Gemini request: tidies the model name, retries with a working model if Google rejects the name, and explains billing errors in plain words
async function gemini(body, model) {
  const tried = [];
  for (const m of [...new Set([model || CFG.aiModelOk || geminiModel(CFG.aiModel), geminiModel(CFG.aiModel), ...GEMINI_FALLBACKS])]) {
    tried.push(m);
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': CFG.aiKey }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); const msg = (j.error && j.error.message) || String(r.status);
    if (r.ok) { if (CFG.aiModelOk !== m) { CFG.aiModelOk = m; saveCfg(); } return j; }
    if ((r.status === 404 || r.status === 400) && /model|not found|not supported|name format/i.test(msg)) continue; // try the next model
    if (/prepayment credits|billing|402/i.test(msg) || r.status === 402) throw new Error('Your Gemini credits have run out. Top up in AI Studio, or use a free key from a project without billing (Settings → AI). The free sections still work');
    if (r.status === 429) throw new Error('Gemini\'s free limit is used up for now. Try again later, or tomorrow');
    if (r.status === 401 || r.status === 403 || /API key/i.test(msg)) throw new Error('Gemini didn\'t accept the API key. Check it in Settings → AI');
    throw new Error(msg);
  }
  throw new Error(`None of these Gemini models worked with your key: ${tried.join(', ')}. Check the Model box in Settings → AI`);
}
window.gemini = gemini; window.geminiModel = geminiModel;
async function aiCall(prompt, { system = '', max = 1200 } = {}) {
  if (!CFG.aiKey && !CFG.groqKey) throw new Error('Add an AI API key in Settings → AI');
  if (CFG.aiProvider === 'gemini' && CFG.aiKey) {
    try {
      const j = await gemini({ systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: max * 4, temperature: 0.6, ...(/JSON/.test(system) ? { responseMimeType: 'application/json' } : {}) } });
      const t = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || []).map(p => p.text || '').join('');
      if (!t) throw new Error('Empty reply' + (j.candidates && j.candidates[0] ? ' (' + j.candidates[0].finishReason + ')' : ''));
      return t;
    } catch (e) { if (!CFG.groqKey) throw e; console.warn('Gemini failed, using the Groq backup', e); }
    return chatCall(prompt, system, max, GROQ_BASE, CFG.groqKey, CFG.groqModel || GROQ_MODEL);
  }
  if (CFG.aiProvider === 'groq') return chatCall(prompt, system, max, GROQ_BASE, CFG.aiKey || CFG.groqKey, CFG.aiModel || GROQ_MODEL);
  if (!CFG.aiKey) return chatCall(prompt, system, max, GROQ_BASE, CFG.groqKey, CFG.groqModel || GROQ_MODEL);
  return chatCall(prompt, system, max, CFG.aiBase || 'https://api.openai.com/v1', CFG.aiKey, CFG.aiModel);
}
// OpenAI-style chat (Groq, OpenRouter, OpenAI…)
const GROQ_BASE = 'https://api.groq.com/openai/v1', GROQ_MODEL = 'llama-3.3-70b-versatile';
const GROQ_FALLBACKS = ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'];
// Groq retires models now and then, so ask it which chat models this key can use and rank them
const GROQ_SKIP = /whisper|tts|guard|orpheus|playai|compound|distil|transcri|speech|audio|vision-only|embed/i;
const GROQ_RANK = [/gpt-oss-120b/, /llama-4-maverick/, /kimi/, /qwen/, /llama-3\.3-70b/, /deepseek/, /llama-4/, /gpt-oss-20b/, /gemma/, /llama/];
let GROQ_LIST = null;
async function groqModels(key, fresh) {
  if (GROQ_LIST && !fresh) return GROQ_LIST;
  const c = CFG.groqList; if (!fresh && c && Date.now() - c.t < 86400000 && c.ids.length) return GROQ_LIST = c.ids;
  try {
    const r = await fetch(GROQ_BASE + '/models', { headers: { Authorization: 'Bearer ' + key } }); if (!r.ok) return GROQ_FALLBACKS;
    const ids = ((await r.json()).data || []).filter(m => m.active !== false && !GROQ_SKIP.test(m.id)).map(m => m.id);
    const score = id => { const i = GROQ_RANK.findIndex(re => re.test(id)); return i < 0 ? 99 : i; };
    ids.sort((a, b) => score(a) - score(b));
    if (ids.length) { CFG.groqList = { t: Date.now(), ids }; saveCfg(); }
    return GROQ_LIST = ids.length ? ids : GROQ_FALLBACKS;
  } catch { return GROQ_FALLBACKS; }
}
window.groqModels = groqModels;
async function chatCall(prompt, system, max, base, key, model) {
  let models = [model];
  if (base === GROQ_BASE) { const live = await groqModels(key); models = [...new Set([...(live.includes(model) ? [model] : []), ...live])].slice(0, 5); }
  let last, strict = /JSON/.test(system);
  for (let k = 0; k < models.length; k++) {
    const m = models[k];
    const r = await fetch(base + '/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: m, max_tokens: Math.max(max, 256), temperature: 0.6, ...(strict && !/compound/.test(m) ? { response_format: { type: 'json_object' } } : {}), messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }] })
    });
    const j = await r.json().catch(() => ({})); const msg = (j.error && (j.error.message || j.error)) || String(r.status);
    // strict JSON mode refused the model's own almost-JSON: use that text (Pustak repairs it), or ask again without strict mode
    if (!r.ok && /validate JSON|json_validate_failed|failed_generation/i.test(msg)) {
      const fg = j.error && j.error.failed_generation; if (fg && String(fg).trim()) return String(fg);
      strict = false; k--; continue;
    }
    if (r.ok) {
      const ch = (j.choices || [])[0] || {}; const txt = ((ch.message || {}).content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (txt && ch.finish_reason !== 'length') return txt;
      if (txt && m === models[models.length - 1]) return txt;
      last = txt ? 'The AI reply was cut off' : 'The AI sent an empty reply'; max = Math.min(max * 2, 4000); continue; // try again with more room / the next model
    }
    last = msg;
    if ((r.status === 404 || r.status === 400) && /model/i.test(msg)) { if (base === GROQ_BASE) { CFG.groqList = null; GROQ_LIST = null; } continue; }
    if (r.status === 401) throw new Error('The AI key was not accepted. Check it in Settings → AI');
    if (r.status === 429) throw new Error('The free AI limit is used up for now. Try again in a little while');
    throw new Error(msg);
  }
  throw new Error(last || 'No model worked');
}
const SYS = 'You are a thoughtful reading companion inside a personal ebook and audiobook app. Be concise, warm and concrete. Use short headings and bullet points. Never reveal plot or content beyond the text you are given unless explicitly asked.';

// Shows an AI result sheet with caching & regenerate
async function aiSheet(title, key, run, extra = '') {
  sheet(`<h3>✨ ${esc(title)}</h3>${extra}<div id="aiOut"><div class="ai-out"><span class="spin"></span> Thinking…</div></div>`);
  const draw = (txt, cached) => {
    const o = $('#aiOut'); if (!o) return;
    o.innerHTML = `<div class="ai-out">${md(txt)}</div><div class="row" style="margin-top:10px"><button class="btn sm" id="aiCopy">Copy</button><button class="btn sm" id="aiRe">↻ Regenerate</button>${cached ? '<span class="small muted">saved earlier</span>' : ''}</div>`;
    $('#aiCopy').onclick = () => navigator.clipboard.writeText(txt).then(() => toast('Copied'));
    $('#aiRe').onclick = () => go2(true);
  };
  const go2 = async force => {
    if (key && !force && S.ai[key]) return draw(S.ai[key].x, true);
    const o = $('#aiOut'); if (o) o.innerHTML = '<div class="ai-out"><span class="spin"></span> Thinking…</div>';
    try { const t = await run(); if (key) { S.ai[key] = { x: t, t: Date.now() }; saveState(); } draw(t); }
    catch (e) { const o2 = $('#aiOut'); if (o2) o2.innerHTML = `<div class="ai-out">⚠ ${esc(e.message)}</div>${/key/i.test(e.message) ? '<button class="btn sm pri" onclick="closeSheet();go(\'settings\')">Open settings</button>' : ''}`; }
  };
  go2(false);
}

/* ---------- text context helpers ---------- */
async function epubSectionText(book, section) {
  try { await section.load(book.load.bind(book)); const t = (section.document.body.textContent || '').replace(/\s+/g, ' ').trim(); section.unload(); return t; } catch { return ''; }
}
// Text the reader has read so far (up to current position), last `chars` characters
async function textSoFar(chars = 40000) {
  if (R.kind === 'pdf') {
    let out = ''; for (let n = R.page; n >= 1 && out.length < chars; n--) { const tc = await (await R.pdf.getPage(n)).getTextContent(); out = tc.items.map(i => i.str).join(' ') + '\n' + out; }
    return out.slice(-chars);
  }
  const loc = R.rend.currentLocation(); const items = R.book.spine.spineItems;
  const idx = loc.start.index; let out = '';
  const cur = await epubSectionText(R.book, items[idx]);
  const frac = loc.start.displayed ? loc.start.displayed.page / loc.start.displayed.total : 0.5;
  out = cur.slice(0, Math.ceil(cur.length * frac));
  for (let i = idx - 1; i >= 0 && out.length < chars; i--) out = (await epubSectionText(R.book, items[i])) + '\n\n' + out;
  return out.slice(-chars);
}
async function chapterText() {
  if (R.kind === 'pdf') {
    let out = ''; const from = Math.max(1, R.page - 4), to = Math.min(R.pdf.numPages, R.page + 4);
    for (let n = from; n <= to; n++) out += (await (await R.pdf.getPage(n)).getTextContent()).items.map(i => i.str).join(' ') + '\n';
    return { text: out, label: `pages ${from}–${to}` };
  }
  const loc = R.rend.currentLocation(); const sec = R.book.spine.spineItems[loc.start.index];
  return { text: await epubSectionText(R.book, sec), label: R.chapter || 'this chapter' };
}
// For audiobooks: if a matching ebook exists, read its text up to the same %.
async function ebookTextAtPct(eb, pct, chars = 30000) {
  if (eb.type === 'epub') {
    const bk = ePub(await fileBuffer(eb.files[0])); await bk.ready;
    const items = bk.spine.spineItems; const texts = [];
    for (const it of items) texts.push(await epubSectionText(bk, it));
    bk.destroy();
    const all = texts.join('\n\n'); return all.slice(0, Math.floor(all.length * pct)).slice(-chars);
  }
  const src = eb.local ? { data: await LOCAL[eb.files[0].id].arrayBuffer() } : swReady() ? { url: './stream/' + eb.files[0].id } : { data: await fileBuffer(eb.files[0]) };
  const pdf = await pdfjsLib.getDocument(src).promise; const upto = Math.max(1, Math.round(pdf.numPages * pct)); let out = '';
  for (let n = upto; n >= 1 && out.length < chars; n--) out = (await (await pdf.getPage(n)).getTextContent()).items.map(i => i.str).join(' ') + '\n' + out;
  pdf.destroy(); return out.slice(-chars);
}
function bookLine(b) { const m = meta(b); return `"${m.title}"${m.author ? ' by ' + m.author : ''}`; }
function notesFor(b) {
  const hl = S.highlights.filter(h => h.bookId === b.id).slice(0, 25).map(h => '- ' + h.text.slice(0, 300) + (h.note ? ` (my note: ${h.note})` : ''));
  const bm = (S.bookmarks[b.id] || []).filter(x => x.note).map(x => `- ${x.label}: ${x.note}`);
  return [...hl, ...bm].join('\n');
}

/* ---------- AI actions ---------- */
async function aiRecap(b) {
  if (R.b && R.b.id === b.id) {
    return aiSheet('Recap so far', null, async () => {
      const t = await textSoFar(45000);
      return aiCall(`I'm reading ${bookLine(b)} and I'm ${Math.round(R.pct * 100)}% through. Here is the most recent text I've read (ending exactly where I stopped):\n\n${t}\n\nGive me a "Previously on…" recap so I can continue: 1) a 3-4 sentence story-so-far / argument-so-far, 2) key people or ideas to remember, 3) exactly where I stopped. No spoilers beyond this text.`, { system: SYS });
    });
  }
  if (b.type === 'audio') return aiAudioRecap(b);
  await openReader(b); setTimeout(() => aiRecap(b), 800);
}
async function aiAudioRecap(b) {
  const p = prog(b.id) || {}; const pct = P.book === b ? P.pct() : p.pct || 0; const eb = matchBook(b, 'ebook');
  return aiSheet('Recap so far', null, async () => {
    if (eb) {
      const t = await ebookTextAtPct(eb, pct);
      return aiCall(`I'm listening to the audiobook of ${bookLine(b)}, ${Math.round(pct * 100)}% through. Here is the matching ebook text up to roughly where I am:\n\n${t}\n\nGive me a "Previously on…" recap: story/argument so far, key people or ideas, and where I am now. No spoilers beyond this text.`, { system: SYS });
    }
    return aiCall(`I'm listening to the audiobook of ${bookLine(b)}. I'm about ${Math.round(pct * 100)}% through, currently at "${chapName(b, P.book === b ? P.i : p.track || 0)}".\nMy notes so far:\n${notesFor(b) || '(none)'}\n\nUsing your general knowledge of this book, give a short recap of what has likely happened up to this point and what to keep in mind. Do NOT reveal anything after this point. If you don't know this book well, say so and summarise my notes instead.`, { system: SYS });
  }, eb ? '' : '<p class="small muted">No matching ebook text, so this recap uses the AI\'s general knowledge and may be inaccurate. Add the ebook with the same title for an exact recap.</p>');
}
function aiReaderMenu() {
  const b = R.b;
  sheet(`<h3>✨ AI for this book</h3><div class="list">
    <button data-a="recap">⏪ Recap so far (no spoilers)</button>
    <button data-a="sum">📄 Summarise this chapter</button>
    <button data-a="sumd">📑 Detailed chapter notes</button>
    <button data-a="ask">❓ Ask this book a question</button>
    <button data-a="xray">🧩 Characters, people & terms so far</button>
    <button data-a="ideas">💡 Key ideas → action points</button>
    <button data-a="quotes">📸 Find quotable lines for a post</button>
    <button data-a="flash">🃏 Flashcards to remember this chapter</button></div>`, s => $$('[data-a]', s).forEach(x => x.onclick = () => runReaderAI(x.dataset.a, b)));
}
async function runReaderAI(a, b) {
  const ch = () => chapterText();
  const keyCh = () => `${a}:${b.id}:${R.kind === 'pdf' ? 'p' + R.page : (R.rend.currentLocation().start.index)}`;
  if (a === 'recap') return aiRecap(b);
  if (a === 'sum' || a === 'sumd') return aiSheet(a === 'sum' ? 'Chapter summary' : 'Chapter notes', keyCh(), async () => {
    const c = await ch();
    return aiCall(`Book: ${bookLine(b)}. Section: ${c.label}.\n\n${c.text.slice(0, 60000)}\n\n${a === 'sum' ? 'Summarise this section in 5-7 bullet points, then one line: "Why it matters".' : 'Write detailed study notes for this section: main points with supporting details, important examples, any definitions, and 3 takeaways.'}`, { system: SYS });
  });
  if (a === 'ask') {
    sheet(`<h3>❓ Ask ${esc(meta(b).title)}</h3><textarea id="aq" placeholder="e.g. Who is Marcus again? What are the 3 laws so far?"></textarea><button class="btn pri" id="aqGo" style="margin-top:10px">Ask</button><div id="aiOut"></div>`, s => {
      $('#aqGo', s).onclick = async () => {
        const q = $('#aq', s).value.trim(); if (!q) return;
        $('#aiOut').innerHTML = '<div class="ai-out"><span class="spin"></span> Reading…</div>';
        try {
          const t = await textSoFar(60000);
          const ans = await aiCall(`Book: ${bookLine(b)}. Text I have read so far (up to my current position):\n\n${t}\n\nMy question: ${q}\n\nAnswer from this text. If the answer isn't in it, say so. Quote short phrases where helpful. No spoilers beyond this text.`, { system: SYS });
          $('#aiOut').innerHTML = `<div class="ai-out">${md(ans)}</div>`;
        } catch (e) { $('#aiOut').innerHTML = `<div class="ai-out">⚠ ${esc(e.message)}</div>`; }
      };
    }); return;
  }
  if (a === 'xray') return aiSheet('X-Ray: people & terms', null, async () => aiCall(`Book: ${bookLine(b)}. Text read so far:\n\n${await textSoFar(60000)}\n\nList the important characters/people, places and special terms that appeared so far, each with a one-line description. Group them. No spoilers.`, { system: SYS }));
  if (a === 'ideas') return aiSheet('Key ideas', keyCh(), async () => { const c = await ch(); return aiCall(`Book: ${bookLine(b)}, ${c.label}:\n\n${c.text.slice(0, 60000)}\n\nExtract the key ideas as: **Idea** – one-line explanation – one practical action I can take this week. Max 6.`, { system: SYS }); });
  if (a === 'flash') return aiSheet('Flashcards', keyCh(), async () => { const c = await ch(); return aiCall(`From this section of ${bookLine(b)}:\n\n${c.text.slice(0, 50000)}\n\nWrite 8 flashcards as "Q: … / A: …" pairs to help me remember it.`, { system: SYS }); });
  if (a === 'quotes') {
    sheet(`<h3>📸 Quotable lines</h3><div id="aiOut"><div class="ai-out"><span class="spin"></span> Finding the best lines…</div></div>`);
    try {
      const c = await ch();
      const raw = await aiCall(`From this section of ${bookLine(b)}:\n\n${c.text.slice(0, 50000)}\n\nPick the 6 most quotable, shareable lines for Instagram. Copy them EXACTLY from the text (each under 40 words). Return only JSON in this shape: {"quotes":["line 1","line 2"]}`, { system: 'Return only valid JSON.', max: 900 });
      const pj = parseJSON(raw); const arr = Array.isArray(pj) ? pj : (pj.quotes || Object.values(pj).find(Array.isArray) || []);
      const m = meta(b);
      $('#aiOut').innerHTML = arr.map((q, i) => `<div class="hl"><q>${esc(q)}</q><div class="acts"><button class="btn sm pri" data-q="${i}">📸 Make post</button><button class="btn sm" data-s="${i}">★ Save</button></div></div>`).join('');
      $$('[data-q]').forEach(x => x.onclick = () => openCardMaker({ text: arr[+x.dataset.q], title: m.title, author: m.author, bookId: b.id }));
      $$('[data-s]').forEach(x => x.onclick = () => { S.highlights.unshift({ id: uid(), bookId: b.id, title: m.title, author: m.author, text: arr[+x.dataset.s], chapter: c.label, color: 'blue', created: Date.now(), at: Date.now(), cfi: null, page: R.kind === 'pdf' ? R.page : null }); saveState(); x.textContent = '✓ Saved'; });
    } catch (e) { $('#aiOut').innerHTML = `<div class="ai-out">⚠ ${esc(e.message)}</div>`; }
  }
}
function aiAudioMenu(b) {
  const eb = matchBook(b, 'ebook');
  sheet(`<h3>✨ AI for this audiobook</h3><div class="list">
    <button data-a="recap">⏪ Recap so far</button>
    <button data-a="about">📘 What is this book about? (no spoilers)</button>
    <button data-a="ask">❓ Ask about the book</button>
    <button data-a="notes">🗒 Summarise my bookmarks & notes</button></div>
    ${eb ? '<p class="small muted">Matching ebook found, so recaps use the real text.</p>' : '<p class="small muted">Tip: put the ebook with the same title in your library for exact recaps and quotes.</p>'}`, s => $$('[data-a]', s).forEach(x => x.onclick = () => {
    const a = x.dataset.a;
    if (a === 'recap') aiAudioRecap(b);
    if (a === 'about') aiBookAbout(b);
    if (a === 'notes') aiSheet('My notes summarised', null, () => aiCall(`Book: ${bookLine(b)}. My bookmarks/notes:\n${notesFor(b) || '(none yet)'}\n\nTurn these into a tidy summary of what I found important, with 3 takeaways.`, { system: SYS }));
    if (a === 'ask') sheet(`<h3>❓ Ask about ${esc(meta(b).title)}</h3><textarea id="aq"></textarea><button class="btn pri" id="aqGo" style="margin-top:10px">Ask</button><div id="aiOut"></div>`, s2 => {
      $('#aqGo', s2).onclick = async () => {
        $('#aiOut').innerHTML = '<div class="ai-out"><span class="spin"></span></div>';
        try { const pct = P.book === b ? P.pct() : (prog(b.id) || {}).pct || 0; const ctx = eb ? await ebookTextAtPct(eb, pct, 40000) : ''; const ans = await aiCall(`Book: ${bookLine(b)}. I'm ${Math.round(pct * 100)}% through.${ctx ? '\nText so far:\n' + ctx : ''}\nQuestion: ${$('#aq').value}\nAnswer without spoilers beyond my position.`, { system: SYS }); $('#aiOut').innerHTML = `<div class="ai-out">${md(ans)}</div>`; }
        catch (e) { $('#aiOut').innerHTML = `<div class="ai-out">⚠ ${esc(e.message)}</div>`; }
      };
    });
  }));
}
function aiBookAbout(b) {
  aiSheet('About this book', 'about:' + b.id, () => aiCall(`Tell me about ${bookLine(b)} without spoilers: what it's about, who it's for, the main themes or ideas, and why people like it. If you don't know it, say so honestly.`, { system: SYS }));
}
function aiExplain(text) {
  const b = R.b;
  aiSheet('Explain', null, async () => {
    let ctx = ''; try { ctx = (await chapterText()).text; const i = ctx.indexOf(text.slice(0, 40)); ctx = i >= 0 ? ctx.slice(Math.max(0, i - 2500), i + 2500) : ctx.slice(0, 5000); } catch { }
    return aiCall(`In ${bookLine(b)}, I highlighted: "${text}"\n\nSurrounding text:\n${ctx}\n\nExplain what this means in simple words (and in Hindi in one line at the end if helpful). If it's a single word, give its meaning in this context.`, { system: SYS, max: 600 });
  });
}

/* ---------- Quotes tab ---------- */
let HF = { q: '', book: '', mode: 'quotes', wf: 'learning' };
function renderHighlights() {
  const el = $('#v-highlights');
  const nW = (S.words || []).filter(w => !w.learned).length;
  const tabs = `<div class="chips" style="margin-top:14px">${[['quotes', '❝ Quotes (' + S.highlights.length + ')'], ['words', '🔤 Words' + (nW ? ' (' + nW + ')' : '')]].map(([k, l]) => `<button class="chip ${HF.mode === k ? 'on' : ''}" data-mode="${k}">${l}</button>`).join('')}</div>`;
  const bindTabs = () => $$('[data-mode]', el).forEach(b => b.onclick = () => { HF.mode = b.dataset.mode; renderHighlights(); });
  if (HF.mode === 'words') { el.innerHTML = tabs + '<div id="wordsBox"></div>'; renderWords($('#wordsBox')); bindTabs(); return; }
  const books = [...new Map(S.highlights.map(h => [h.bookId, h.title])).entries()];
  const list = S.highlights.filter(h => (!HF.book || h.bookId === HF.book) && (!HF.q || (h.text + ' ' + (h.note || '') + ' ' + h.title).toLowerCase().includes(HF.q.toLowerCase())));
  el.innerHTML = tabs + `
    <div class="row" style="margin-bottom:10px"><input id="hq" placeholder="Search highlights…" value="${esc(HF.q)}" class="grow"><select id="hb" style="width:auto;max-width:40%"><option value="">All books</option>${books.map(([id, t]) => `<option value="${esc(id)}" ${HF.book === id ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
    <div class="row" style="flex-wrap:wrap;margin-bottom:14px"><button class="btn sm" id="hNew">＋ New quote card</button><button class="btn sm" id="hDig">✨ Weekly digest</button><button class="btn sm" id="hExp">⬇ Export</button></div>
    <div id="hlist">${list.length ? list.map(h => hlCard(h)).join('') : '<div class="empty"><b>❝</b>No highlights yet. Select text while reading to save quotes, then turn them into Instagram/YouTube posts.</div>'}</div>`;
  $('#hq').oninput = e => { HF.q = e.target.value; clearTimeout(HF.t); HF.t = setTimeout(() => { renderHighlights(); const i = $('#hq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); };
  $('#hb').onchange = e => { HF.book = e.target.value; renderHighlights(); };
  $('#hNew').onclick = () => openCardMaker({ text: '', title: '', author: '' });
  $('#hExp').onclick = () => {
    const by = {}; S.highlights.forEach(h => (by[h.title] = by[h.title] || []).push(h));
    const txt = Object.entries(by).map(([t, hs]) => `# ${t}${hs[0].author ? ' — ' + hs[0].author : ''}\n\n` + hs.map(h => `> ${h.text}\n${h.note ? '\n**Note:** ' + h.note + '\n' : ''}\n*${h.chapter || ''}*\n`).join('\n')).join('\n\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/markdown' })); a.download = `pustak-highlights-${dayKey()}.md`; a.click();
  };
  $('#hDig').onclick = () => {
    const wk = S.highlights.filter(h => Date.now() - h.created < 7 * 86400000);
    if (!wk.length) return toast('No highlights in the last 7 days');
    aiSheet('Weekly digest', null, () => aiCall(`Here are my highlights and notes from this week's reading:\n\n${wk.map(h => `- "${h.text.slice(0, 400)}" (${h.title}${h.note ? '; my note: ' + h.note : ''})`).join('\n')}\n\nWrite my weekly reading digest: 1) the big themes, 2) the 3 most powerful insights and how to apply them, 3) 3 Instagram caption ideas with hashtags based on these quotes.`, { system: SYS, max: 1400 }));
  };
  bindHlCards(el, false); bindTabs();
}
window.renderHighlights = renderHighlights;

/* ---------- quote card maker ---------- */
const CARD_SIZES = { post: [1080, 1350, 'Post 4:5'], square: [1080, 1080, 'Square'], story: [1080, 1920, 'Story / Reel / Short'] };
const TEMPLATES = {
  midnight: { name: 'Midnight', bg: ['#1b1530', '#3b2557'], tx: '#fbf6ff', ac: '#ffb84d', font: 'Georgia, serif', italic: true },
  paper: { name: 'Paper', bg: ['#f6efdf', '#efe4cc'], tx: '#3d2f22', ac: '#b5651d', font: 'Georgia, serif', border: true },
  sunset: { name: 'Sunset', bg: ['#ff7e5f', '#feb47b'], tx: '#ffffff', ac: '#fff3d6', font: 'system-ui, sans-serif', bold: true },
  mint: { name: 'Mint', bg: ['#e7f6ee', '#cdebdc'], tx: '#173d2b', ac: '#1f9d63', font: '"Palatino Linotype", Palatino, Georgia, serif' },
  bold: { name: 'Bold', bg: ['#0e0e0e', '#0e0e0e'], tx: '#ffffff', ac: '#ffdd00', font: 'system-ui, sans-serif', bold: true, mark: true },
  kindle: { name: 'Kindle', bg: ['#ffffff', '#ffffff'], tx: '#1a1a1a', ac: '#f0b400', font: 'Georgia, serif', kindle: true },
  ocean: { name: 'Ocean', bg: ['#0f2027', '#2c5364'], tx: '#e8f6ff', ac: '#7fd6ff', font: 'system-ui, sans-serif' },
  cover: { name: 'Book cover', bg: ['#111', '#111'], tx: '#ffffff', ac: '#ffb84d', font: 'Georgia, serif', useCover: true }
};
let QC = null;
function openCardMaker(h) {
  QC = { text: h.text || '', title: h.title || '', author: h.author || '', bookId: h.bookId, tpl: QC ? QC.tpl : 'midnight', size: QC ? QC.size : 'post', handle: CFG.handle, showCover: true };
  const words = () => QC.text.trim().split(/\s+/).filter(Boolean).length;
  sheet(`<h3>📸 Quote post</h3><canvas id="qcPrev"></canvas>
    <label class="f">Format</label><div class="opt">${Object.entries(CARD_SIZES).map(([k, v]) => `<button class="chip ${QC.size === k ? 'on' : ''}" data-sz="${k}">${v[2]}</button>`).join('')}</div>
    <label class="f">Style</label><div class="opt">${Object.entries(TEMPLATES).map(([k, t]) => `<button class="chip ${QC.tpl === k ? 'on' : ''}" data-tp="${k}" style="background:linear-gradient(135deg,${t.bg[0]},${t.bg[1]});color:${t.tx};border-color:${QC.tpl === k ? 'var(--ac)' : 'transparent'}">${t.name}</button>`).join('')}</div>
    <label class="f">Quote <span class="muted" id="qcW"></span></label><textarea id="qcT">${esc(QC.text)}</textarea>
    <div class="row"><div class="grow"><label class="f">Book</label><input id="qcB" value="${esc(QC.title)}"></div><div class="grow"><label class="f">Author</label><input id="qcA" value="${esc(QC.author)}"></div></div>
    <label class="f">Your handle</label><input id="qcH" value="${esc(QC.handle)}" placeholder="@yourpage">
    <div class="row" style="margin-top:14px;flex-wrap:wrap"><button class="btn pri" id="qcD">⬇ Download PNG</button><button class="btn" id="qcS">↗ Share</button><button class="btn" id="qcAll">⬇ All 3 sizes</button><button class="btn" id="qcCap">✨ Caption</button></div>
    <div id="qcCapOut"></div>
    <p class="small muted">Keep excerpts short (a few lines) and always credit the author and book.</p>`, s => {
    const upd = () => { QC.text = $('#qcT', s).value; QC.title = $('#qcB', s).value; QC.author = $('#qcA', s).value; QC.handle = $('#qcH', s).value; const w = words(); $('#qcW', s).textContent = `(${w} words${w > 60 ? ' ⚠ long, consider trimming' : ''})`; drawCard($('#qcPrev', s)); };
    ['qcT', 'qcB', 'qcA', 'qcH'].forEach(id => $('#' + id, s).oninput = upd);
    $('#qcH', s).onchange = e => { CFG.handle = e.target.value.trim(); saveCfg(); };
    $$('[data-sz]', s).forEach(b => b.onclick = () => { QC.size = b.dataset.sz; $$('[data-sz]', s).forEach(x => x.classList.toggle('on', x === b)); upd(); });
    $$('[data-tp]', s).forEach(b => b.onclick = () => { QC.tpl = b.dataset.tp; $$('[data-tp]', s).forEach(x => { x.classList.toggle('on', x === b); x.style.borderColor = x === b ? 'var(--ac)' : 'transparent'; }); upd(); });
    $('#qcD', s).onclick = () => downloadCard(QC.size);
    $('#qcAll', s).onclick = async () => { for (const k of Object.keys(CARD_SIZES)) { await downloadCard(k); await sleep(400); } };
    $('#qcS', s).onclick = async () => {
      const blob = await cardBlob(QC.size); const file = new File([blob], cardName(QC.size), { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], text: `"${QC.text.slice(0, 120)}" — ${QC.author}` }).catch(() => { });
      else downloadCard(QC.size);
    };
    $('#qcCap', s).onclick = async () => {
      const o = $('#qcCapOut', s); o.innerHTML = '<div class="ai-out"><span class="spin"></span></div>';
      try { const c = await aiCall(`Write an Instagram caption for a quote post. Quote: "${QC.text}" from "${QC.title}" by ${QC.author}. Give: a 2-3 line reflective caption in English (with one Hindi line option), a call-to-action question, and 12 relevant hashtags. Credit the author.`, { system: 'You write engaging, authentic book-community captions.', max: 500 }); o.innerHTML = `<div class="ai-out">${md(c)}</div><button class="btn sm" id="capCopy">Copy caption</button>`; $('#capCopy').onclick = () => navigator.clipboard.writeText(c).then(() => toast('Caption copied')); }
      catch (e) { o.innerHTML = `<div class="ai-out">⚠ ${esc(e.message)}</div>`; }
    };
    upd();
  });
}
function cardName(size) { return `quote-${(QC.title || 'book').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30)}-${size}.png`; }
async function downloadCard(size) { const blob = await cardBlob(size); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = cardName(size); a.click(); }
async function cardBlob(size) { const c = document.createElement('canvas'); await drawCard(c, size, true); return new Promise(r => c.toBlob(r, 'image/png')); }
function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of text.split(/\n+/)) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    }
    if (line) out.push(line);
  }
  return out;
}
const imgCache = {};
function loadImg(src) { return imgCache[src] || (imgCache[src] = new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; })); }
async function drawCard(canvas, sizeKey, full) {
  const [W, H] = CARD_SIZES[sizeKey || QC.size]; const T = TEMPLATES[QC.tpl];
  canvas.width = W; canvas.height = H; const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, T.bg[0]); g.addColorStop(1, T.bg[1]); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const cov = QC.bookId && COVERS[QC.bookId];
  if (T.useCover && cov) {
    const im = await loadImg(cov); const s = Math.max(W / im.width, H / im.height);
    ctx.filter = 'blur(28px) brightness(.45)'; ctx.drawImage(im, (W - im.width * s) / 2, (H - im.height * s) / 2, im.width * s, im.height * s); ctx.filter = 'none';
  }
  if (T.border) { ctx.strokeStyle = T.ac; ctx.lineWidth = 4; ctx.strokeRect(50, 50, W - 100, H - 100); ctx.lineWidth = 1.5; ctx.strokeRect(64, 64, W - 128, H - 128); }
  const pad = 120; const maxW = W - pad * 2;
  const footerH = 230; const topY = sizeKey === 'story' || (!sizeKey && QC.size === 'story') ? 330 : 200;
  const boxH = H - topY - footerH - 60;
  // big quote mark
  ctx.fillStyle = T.ac; ctx.globalAlpha = 0.9; ctx.font = `bold 200px Georgia, serif`; ctx.textBaseline = 'alphabetic';
  if (!T.kindle) ctx.fillText('“', pad - 20, topY + 40); ctx.globalAlpha = 1;
  // fit text
  const text = (QC.text || 'Select a line you love…').trim();
  let fs = 76, lines, lh;
  const style = (T.italic ? 'italic ' : '') + (T.bold ? '700 ' : '500 ');
  for (; fs >= 30; fs -= 2) { ctx.font = `${style}${fs}px ${T.font}`; lines = wrapLines(ctx, text, maxW); lh = fs * 1.38; if (lines.length * lh <= boxH) break; }
  const blockH = lines.length * lh; let y = topY + 80 + Math.max(0, (boxH - blockH) / 2);
  ctx.textBaseline = 'top';
  for (const ln of lines) {
    if (T.mark || T.kindle) { const w = ctx.measureText(ln).width; ctx.fillStyle = T.kindle ? '#fde68a' : T.ac; ctx.globalAlpha = T.kindle ? 1 : 0.95; ctx.fillRect(pad - 10, y - fs * 0.08, w + 20, fs * 1.22); ctx.globalAlpha = 1; ctx.fillStyle = T.kindle ? T.tx : '#111'; }
    else ctx.fillStyle = T.tx;
    ctx.fillText(ln, pad, y); y += lh;
  }
  // footer
  const fy = H - footerH;
  ctx.fillStyle = T.ac; ctx.fillRect(pad, fy, 90, 6);
  let tx = pad;
  if (cov && QC.showCover && !T.useCover) {
    try { const im = await loadImg(cov); const ch = 150, cw = ch * im.width / im.height; ctx.drawImage(im, W - pad - cw, fy + 30, cw, ch); } catch { }
  }
  ctx.fillStyle = T.tx; ctx.font = `700 40px ${T.font}`; ctx.fillText(QC.author ? '— ' + QC.author : '', tx, fy + 34);
  ctx.globalAlpha = 0.8; ctx.font = `italic 34px ${T.font}`; ctx.fillText(QC.title || '', tx, fy + 88, W - pad * 2 - 140); ctx.globalAlpha = 1;
  if (QC.handle) { ctx.globalAlpha = 0.65; ctx.font = `500 30px system-ui, sans-serif`; ctx.fillText(QC.handle, tx, fy + 150); ctx.globalAlpha = 1; }
}
