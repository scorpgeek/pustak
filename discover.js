/* Pustak — ✨ Discover: a daily magazine for when you open the app with a blank mind.
   Book of the day, surprises (wildcard, blind date, genre wheel, opposite of me), what the world is reading
   (Open Library trending, NYT lists, live "what's buzzing"), critics' corner, award shelf, 24 categories,
   picks for you, and a "love books more" corner (trivia, did-you-know, monthly challenge). */
'use strict';
const D = { genre: null, blind: null, reveal: false, wild: null, trivia: null, answered: null };
const GENRES = [
  ['Literary fiction', '📖', 'literature'], ['Mystery & crime', '🕵️', 'mystery_and_detective_stories'], ['Thrillers', '⚡', 'thrillers'], ['Science fiction', '🚀', 'science_fiction'],
  ['Fantasy', '🐉', 'fantasy'], ['Historical fiction', '🏛️', 'historical_fiction'], ['Romance', '💞', 'romance'], ['Horror', '🕯️', 'horror'],
  ['Humour', '😂', 'humor'], ['Poetry', '🪶', 'poetry'], ['Graphic novels', '🎨', 'graphic_novels'], ['Biography & memoir', '👤', 'biography'],
  ['History', '📜', 'history'], ['Science', '🔬', 'science'], ['Philosophy', '🤔', 'philosophy'], ['Psychology', '🧠', 'psychology'],
  ['Business & money', '💼', 'business'], ['Travel', '🧭', 'travel'], ['Nature', '🌿', 'nature'], ['Food & cooking', '🍲', 'cooking'],
  ['Mythology', '🔱', 'mythology'], ['India', '🇮🇳', 'india'], ['Short stories', '✂️', 'short_stories'], ['Children\'s classics', '🧸', 'juvenile_fiction']
];
const today = () => dayKey();
const dseed = (s = '') => hash(today() + s);

/* ---------- live web search (Gemini with Google Search grounding) ---------- */
async function aiWeb(prompt, max = 1600) {
  if (window.PUSTAK_DEMO) throw new Error('demo');
  if (!CFG.aiKey && !CFG.groqKey) throw new Error('Add a free AI key in Settings → AI for live picks');
  const fromKnowledge = async () => { const q = prompt + '\n(No web search is available: answer from your own knowledge, prefer books from the last two years you know about, and keep the JSON format.)'; return { text: CFG.aiProvider === 'gemini' && CFG.groqKey ? await chatCall(q, 'Return valid JSON only.', max, GROQ_BASE, CFG.groqKey, CFG.groqModel || GROQ_MODEL) : await aiCall(q, { max, system: 'Return valid JSON only.' }), sources: [{ uri: 'https://console.groq.com', title: 'From AI knowledge, no live search: may miss very recent news' }] }; };
  if (CFG.aiProvider !== 'gemini' || !CFG.aiKey) return fromKnowledge();
  let j; try { j = await gemini({ contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: max * 4, temperature: 0.7 } }); } catch (e) { if (CFG.groqKey) return fromKnowledge(); throw e; }
  const c = (j.candidates || [])[0] || {}; const text = ((c.content || {}).parts || []).map(p => p.text || '').join('');
  const sources = (((c.groundingMetadata || {}).groundingChunks) || []).map(g => g.web).filter(Boolean).slice(0, 6);
  return { text, sources };
}
// AI replies are sometimes almost-JSON: code fences, trailing commas, smart quotes, "hours": 6-8, unescaped quotes in titles. Repair before giving up.
function parseJSON(t) {
  let x = String(t).replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(json)?/gi, '').replace(/^[^{[]*/, '').replace(/[^}\]]*$/, '');
  try { return JSON.parse(x); } catch { }
  x = x.replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/,\s*([}\]])/g, '$1')                                   // trailing commas
    .replace(/\/\/[^\n"]*$/gm, '')                                    // // comments
    .replace(/:\s*(~|about |approx\.? )?(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*\d+(?:\.\d+)?(\s*(?:h|hrs?|hours?))?/gi, ': $2') // "hours": 6-8 → 6
    .replace(/:\s*~?(\d+(?:\.\d+)?)\s*(h|hrs?|hours?)\b/gi, ': $1')     // "hours": 7h → 7
    .replace(/:\s*(number|null|undefined|NaN)\s*([,}])/g, ': 0$2');
  try { return JSON.parse(x); } catch { }
  // escape stray quotes inside string values: a quote that isn't followed by , : } ] is part of the text
  let out = '', inStr = false;
  for (let i = 0; i < x.length; i++) {
    const ch = x[i];
    if (ch === '\\' && inStr) { out += ch + (x[++i] || ''); continue; }
    if (ch === '"') {
      if (!inStr) { inStr = true; out += ch; continue; }
      const rest = x.slice(i + 1).trimStart(); if (!rest || /^[,:}\]]/.test(rest)) { inStr = false; out += ch; } else out += '\\"';
      continue;
    }
    out += inStr && ch === '\n' ? '\\n' : ch;
  }
  try { return JSON.parse(out); } catch (e) { const c = closeCut(out); if (c !== undefined) return c; throw new Error(String(t).trim() ? 'The AI reply was cut off or not in the expected format. Tap "Try again"' : 'The AI sent an empty reply. Tap "Try again"'); }
}
// a reply cut off mid-way: keep everything up to the last complete item and close the brackets
function closeCut(x) {
  const st = [], cuts = []; let inStr = false;
  for (let i = 0; i < x.length; i++) {
    const ch = x[i];
    if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true; else if (ch === '{' || ch === '[') st.push(ch); else if (ch === '}' || ch === ']') { st.pop(); cuts.push([i + 1, st.slice()]); } else if (ch === ',') cuts.push([i, st.slice()]);
  }
  const close = s2 => s2.slice().reverse().map(c => c === '{' ? '}' : ']').join('');
  for (const [pos, s2] of cuts.reverse()) { try { const v = JSON.parse(x.slice(0, pos).replace(/,\s*$/, '') + close(s2)); if (v && typeof v === 'object') return v; } catch { } }
}
async function cached(key, ttlH, fn) {
  const c = S.ai[key]; if (c && Date.now() - c.t < ttlH * 3600000) return c.x;
  const x = await fn(); S.ai[key] = { x, t: Date.now() }; saveState(); return x;
}
function tasteLine() { const h = habits(); return h.engaged.slice(0, 8).map(x => `"${meta(x.b).title}"`).join(', ') || 'nothing yet'; }
function avoidLine() { return [...LIB.books.map(b => meta(b).title), ...S.want.map(w => w.title)].slice(0, 80).join('; '); }

/* ---------- free, no-key sources: Open Library, Wikipedia, Wikidata ---------- */
const shuf = (a, seed) => { const x = a.slice(); let r = seed == null ? Math.random() * 1e9 : seed; for (let i = x.length - 1; i > 0; i--) { r = (r * 9301 + 49297) % 233280; const j = Math.floor(r / 233280 * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const OLW = {};
async function olWork(key) { if (!OLW[key]) OLW[key] = getJSON(`https://openlibrary.org${key}.json`).catch(e => { delete OLW[key]; throw e; }); return OLW[key]; }
const olCover = id => id ? `https://covers.openlibrary.org/b/id/${id}-M.jpg` : '';
async function olTrend(period, limit = 40) {
  const j = await getJSON(`https://openlibrary.org/trending/${period}.json?limit=${limit}`);
  return (j.works || []).map(w => ({ title: w.title, author: (w.author_name || [])[0] || '', year: w.first_publish_year || '', key: w.key, cover: olCover(w.cover_i), why: w.first_publish_year ? `first published ${w.first_publish_year}` : '' }));
}
async function olSubject(slug, offset = 0, limit = 20) {
  let j = await getJSON(`https://openlibrary.org/subjects/${slug}.json?limit=${limit}&offset=${offset}`);
  if (!(j.works || []).length && offset) j = await getJSON(`https://openlibrary.org/subjects/${slug}.json?limit=${limit}`);
  return (j.works || []).map(w => ({ title: w.title, author: (w.authors || [])[0] ? w.authors[0].name : '', year: w.first_publish_year || '', key: w.key, cover: olCover(w.cover_id), subjects: w.subject || [], why: w.first_publish_year ? `first published ${w.first_publish_year}` : '' }));
}
function cleanDesc(d, max = 340) {
  let t = typeof d === 'string' ? d : (d && d.value) || '';
  t = t.split(/\n-{3,}|\n\*\*|\(\[source\]|\[source\]|Also contained in:|See also:|Contains:/i)[0];
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\[\d+\]:\s*\S+/g, '').replace(/[*_#>]/g, '').replace(/\s+/g, ' ').trim();
  const sents = t.match(/[^.!?]+[.!?]+["”’)]?(\s|$)/g) || (t ? [t] : []);
  let out = ''; for (const x of sents) { if ((out + x).length > max && out) break; out += x; } return out.trim();
}
const BAD_SUBJ = /fiction|accessible|protected|large type|reading level|open library|staff|nyt|award|translation|in library|lending|english|literature|general|juvenile|textbook|criticism|study guide|readers|novel|long now|ebook|bestseller|popular|classic|american|british|series/i;
function vibesOf(subjects, extra) {
  const v = [...new Set((subjects || []).map(s => String(s).toLowerCase().replace(/\(.*?\)/g, '').trim()).filter(s => s.length > 2 && s.length <= 18 && /^[a-z][a-z '\-]+$/.test(s) && !BAD_SUBJ.test(s)))];
  const out = shuf(v).slice(0, 3); if (out.length < 3 && extra) out.push(extra.toLowerCase()); return out;
}
function mask(text, title, author) {
  let t = text; const esc2 = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const words = [title, title.replace(/^(the|a|an)\s+/i, '').split(/[:(]/)[0].trim(), ...String(author || '').split(/\s+/).filter(w => w.length > 2)];
  for (const w of words) if (w && w.length > 2) t = t.replace(new RegExp(esc2(w), 'gi'), '▒▒▒');
  return t;
}
// a random book from a subject that has a real cover and a description
async function freePick(slug, need = 60) {
  for (let tries = 0; tries < 3; tries++) {
    let works = []; try { works = await olSubject(slug, Math.floor(Math.random() * (tries ? 30 : 90)), 20); } catch { }
    for (const w of shuf(dedupe(works).filter(w => w.cover)).slice(0, 4)) {
      const wk = await olWork(w.key).catch(() => null); const desc = cleanDesc(wk && wk.description);
      if (desc.length >= need) return { ...w, desc, subjects: [...(w.subjects || []), ...((wk && wk.subjects) || [])] };
    }
  }
  throw new Error('Could not reach Open Library right now (offline?)');
}
// what critics said, from the book's Wikipedia "Reception" section
async function wikiReception(title, author) {
  const s = await getJSON(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(title + ' ' + (author || '') + ' book')}&srlimit=4&format=json&origin=*`);
  const want = normT(title).slice(0, 10);
  const hit = ((s.query || {}).search || []).find(h => normT(h.title).startsWith(want)); if (!hit) return null;
  const j = await getJSON(`https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&titles=${enc(hit.title)}&format=json&origin=*&redirects=1`);
  const pg = Object.values((j.query || {}).pages || {})[0] || {}; const t = pg.extract || '';
  const m = /\n==+\s*(Critical reception|Reception|Critical response|Reviews?|Literary significance and reception)\s*==+\n([\s\S]*?)(?=\n==[^=]|$)/.exec(t); if (!m) return null;
  const body = m[2].replace(/\n=+[^\n]*=+\n/g, '\n').replace(/\s+/g, ' ').trim(); if (body.length < 60) return null;
  return { text: cleanDesc(body, 420), url: 'https://en.wikipedia.org/wiki/' + enc(pg.title.replace(/ /g, '_')) };
}
const viaAI = async (ai, aiFn, freeFn) => { if (!ai) return freeFn(); if (!CFG.aiKey && !CFG.groqKey) throw new Error('needs a key'); return aiFn(); };
const AK = ai => ai ? ':ai' : '';
const GENRE_INTRO = {
  'Literary fiction': 'Stories that care most about people: how they think, change and fail. Slower, deeper, and often the ones you remember for years.',
  'Mystery & crime': 'A puzzle, a body, and a mind trying to make sense of it. The pleasure is in the clues and the final click.',
  'Thrillers': 'Clocks ticking, stakes rising, short chapters that end on a hook. Built to keep you up past midnight.',
  'Science fiction': 'What if the world worked differently? Big ideas about technology, the future and what makes us human.',
  'Fantasy': 'Other worlds with their own maps, magic and myths. At its best, it says true things about this one.',
  'Historical fiction': 'Time travel by story: real eras and events, seen through the eyes of people who lived them.',
  'Romance': 'Two people, the obstacles between them, and the promise of a happy ending. Comfort with a heartbeat.',
  'Horror': 'Dread, the uncanny and things in the dark. Fear as a way to look at grief, guilt and what we hide.',
  'Humour': 'Books that make you laugh out loud in public. Often sharper and wiser than they first look.',
  'Poetry': 'The most words-per-feeling of any form. Read a few at a time, out loud if you can.',
  'Graphic novels': 'Pictures and words working together. Memoir, history and fiction you can read in an evening.',
  'Biography & memoir': 'Real lives, told up close. A shortcut to decades of someone else\'s experience.',
  'History': 'How we got here: empires, ordinary people, turning points and the stories behind the dates.',
  'Science': 'How the universe, life and your own body work, explained by people who love the questions.',
  'Philosophy': 'Old questions that never go away: how to live, what is real, what we owe each other.',
  'Psychology': 'Why we think, feel and decide the way we do, and what to do about it.',
  'Business & money': 'How companies, markets and money really work, from founders\' stories to habits that build wealth.',
  'Travel': 'Places seen through curious eyes. Armchair journeys and the people met along the way.',
  'Nature': 'Forests, oceans, birds and weather, written with wonder. A calm antidote to screens.',
  'Food & cooking': 'Recipes, food memoirs and the history of what we eat. Reading you can taste.',
  'Mythology': 'Gods, heroes and monsters: the oldest stories, retold. Many modern books are built on them.',
  'India': 'Stories, histories and ideas from the subcontinent, from epics and classics to today\'s cities.',
  'Short stories': 'Whole worlds in twenty pages. Perfect for a commute or a sleepy night.',
  'Children\'s classics': 'Books written for children that adults still love. Pure storytelling, no filler.'
};
const TRIVIA = [
  { q: 'Which Indian epic is, by most counts, the longest poem ever written?', options: ['Ramayana', 'Mahabharata', 'Gita Govinda', 'Shakuntala'], answer: 1, explain: 'The Mahabharata runs to roughly 100,000 couplets (shlokas) in its longest versions.' },
  { q: 'In R. K. Narayan\'s stories, what is the name of the fictional South Indian town?', options: ['Macondo', 'Malgudi', 'Shivapur', 'Chandrapur'], answer: 1, explain: 'Malgudi first appears in Swami and Friends (1935).' },
  { q: 'Macondo is the town at the heart of which novel?', options: ['Midnight\'s Children', 'Love in the Time of Cholera', 'One Hundred Years of Solitude', 'The House of the Spirits'], answer: 2, explain: 'Gabriel García Márquez built the Buendía family saga around Macondo.' },
  { q: 'Who was the first Indian to win the Nobel Prize in Literature?', options: ['Rabindranath Tagore', 'R. K. Narayan', 'Sarojini Naidu', 'Premchand'], answer: 0, explain: 'Tagore won in 1913, largely for Gitanjali.' },
  { q: 'In which language was Gitanjali originally written?', options: ['Hindi', 'Sanskrit', 'Bengali', 'English'], answer: 2, explain: 'Tagore wrote it in Bengali and later made his own English prose translations.' },
  { q: 'Which novel won Arundhati Roy the Booker Prize in 1997?', options: ['The Ministry of Utmost Happiness', 'The God of Small Things', 'The White Tiger', 'Sacred Games'], answer: 1, explain: 'It was her debut novel, set in Kerala.' },
  { q: 'Who created the Bengali detective Feluda?', options: ['Satyajit Ray', 'Sharadindu Bandyopadhyay', 'Sunil Gangopadhyay', 'Bibhutibhushan Bandyopadhyay'], answer: 0, explain: 'The filmmaker Satyajit Ray wrote the Feluda stories, starting in 1965.' },
  { q: 'Who created the detective Byomkesh Bakshi?', options: ['Satyajit Ray', 'Sharadindu Bandyopadhyay', 'Premchand', 'Ruskin Bond'], answer: 1, explain: 'Sharadindu Bandyopadhyay introduced him in the early 1930s.' },
  { q: 'Who wrote the Hindi novel Godaan?', options: ['Premchand', 'Harivansh Rai Bachchan', 'Phanishwar Nath Renu', 'Mahadevi Varma'], answer: 0, explain: 'Godaan (1936) is often called Premchand\'s masterpiece.' },
  { q: 'Mary Shelley began writing Frankenstein at what age?', options: ['18', '25', '31', '40'], answer: 0, explain: 'She started it in 1816, during a ghost-story contest with Lord Byron near Lake Geneva.' },
  { q: 'Which detective is Belgian?', options: ['Sherlock Holmes', 'Hercule Poirot', 'Miss Marple', 'Father Brown'], answer: 1, explain: 'Agatha Christie\'s Poirot is famously not French.' },
  { q: 'Who commands the submarine Nautilus?', options: ['Captain Ahab', 'Captain Hook', 'Captain Nemo', 'Captain Flint'], answer: 2, explain: 'He appears in Jules Verne\'s Twenty Thousand Leagues Under the Seas.' },
  { q: 'Which Vikram Seth novel is one of the longest single-volume novels in English?', options: ['The Golden Gate', 'An Equal Music', 'A Suitable Boy', 'Two Lives'], answer: 2, explain: 'A Suitable Boy runs to about 1,350 pages.' },
  { q: 'The Panchatantra is best described as…', options: ['A book of hymns', 'A collection of animal fables', 'A history of kings', 'A grammar of Sanskrit'], answer: 1, explain: 'Its animal stories teach practical wisdom; it is traditionally attributed to Vishnu Sharma.' },
  { q: 'Who wrote Things Fall Apart?', options: ['Wole Soyinka', 'Chinua Achebe', 'Ngũgĩ wa Thiong\'o', 'Ben Okri'], answer: 1, explain: 'Achebe\'s 1958 novel is one of the most-read African novels.' },
  { q: 'What was Mark Twain\'s real name?', options: ['Samuel Clemens', 'Eric Blair', 'Charles Dodgson', 'Hector Munro'], answer: 0, explain: 'Eric Blair was George Orwell, and Charles Dodgson was Lewis Carroll.' },
  { q: 'George Eliot, author of Middlemarch, was really…', options: ['Mary Ann Evans', 'Charlotte Brontë', 'Elizabeth Gaskell', 'Jane Austen'], answer: 0, explain: 'She used a male pen name so her work would be taken seriously.' },
  { q: 'Which famous line opens Moby-Dick?', options: ['"It was a dark and stormy night"', '"Call me Ishmael"', '"Happy families are all alike"', '"It is a truth universally acknowledged"'], answer: 1, explain: 'Herman Melville\'s novel was published in 1851.' },
  { q: 'Where has Ruskin Bond lived for most of his life since the 1960s?', options: ['Shimla', 'Darjeeling', 'Landour, Mussoorie', 'Ooty'], answer: 2, explain: 'Many of his stories are set in the hills around Mussoorie and Dehradun.' },
  { q: 'In which play does Shakespeare write "To be, or not to be"?', options: ['Macbeth', 'Hamlet', 'King Lear', 'Othello'], answer: 1, explain: 'It is the opening of Hamlet\'s soliloquy in Act 3.' },
  { q: 'Who wrote The Little Prince?', options: ['Albert Camus', 'Jules Verne', 'Antoine de Saint-Exupéry', 'Victor Hugo'], answer: 2, explain: 'Saint-Exupéry was also a pilot, which shows in the story.' },
  { q: 'Who wrote Dracula (1897)?', options: ['Bram Stoker', 'Mary Shelley', 'Edgar Allan Poe', 'Robert Louis Stevenson'], answer: 0, explain: 'Stoker was an Irish theatre manager as well as a writer.' },
  { q: 'Which novel features the Ministry of Truth and Big Brother?', options: ['Brave New World', 'Fahrenheit 451', 'Nineteen Eighty-Four', 'We'], answer: 2, explain: 'George Orwell published it in 1949.' },
  { q: 'What did J. R. R. Tolkien teach at Oxford?', options: ['Chemistry', 'Anglo-Saxon (Old English)', 'Law', 'Astronomy'], answer: 1, explain: 'He was a scholar of old languages and invented Elvish before writing the stories.' }
];
const FACTS = [
  'Premchand first published as "Nawab Rai". His early story collection Soz-e-Watan was banned by the British, and he switched to the name Premchand.',
  'The word "robot" comes from Karel Čapek\'s 1920 play R.U.R. His brother Josef suggested it.',
  'Rabindranath Tagore wrote the national anthems of both India and Bangladesh.',
  'Agatha Christie is listed by Guinness World Records as the best-selling fiction writer of all time.',
  'Arthur Conan Doyle killed off Sherlock Holmes in 1893. Readers were so upset that he later brought him back.',
  'Charles Dickens published most of his novels in monthly or weekly instalments, so readers waited for each part like a TV series.',
  'Old books smell sweet partly because the paper breaks down into compounds such as vanillin, the same one found in vanilla.',
  '"Tsundoku" is a Japanese word for buying books and letting them pile up unread.',
  'Kalidasa\'s Shakuntala was translated into English by William Jones in 1789, and it deeply impressed the German writer Goethe.',
  'Kautilya\'s Arthashastra was rediscovered as a manuscript in 1905 by the scholar R. Shamasastry in Mysore.',
  'Moby-Dick sold poorly in Herman Melville\'s lifetime. Its fame came decades after his death.',
  'Franz Kafka asked his friend Max Brod to burn his unpublished work. Brod published it instead, including The Trial.',
  'Emily Dickinson wrote nearly 1,800 poems, but only about ten were published while she was alive.',
  'Ruskin Bond wrote his first novel, The Room on the Roof, when he was seventeen.',
  'Graham Greene helped R. K. Narayan find a publisher for his first novel, Swami and Friends.',
  'Tolkien says The Hobbit began when he scribbled "In a hole in the ground there lived a hobbit" on a blank page while marking exam papers.',
  'Project Gutenberg, started by Michael Hart in 1971, is the oldest digital library.',
  'Hemingway\'s The Old Man and the Sea won the Pulitzer Prize in 1953.',
  'The Gutenberg Bible, printed in the 1450s, was one of the first major books printed in Europe with movable metal type.',
  'Satyajit Ray\'s family ran Sandesh, a Bengali children\'s magazine, where many Feluda stories first appeared.',
  'Audiobooks began as "talking books" for blind readers in the 1930s, recorded on long-playing records.'
];
const CHALLENGES = [
  'Read one book by an author from a country you have never visited.',
  'Pick a book published before you were born, and finish it this month.',
  'Read a translated book: Hindi, Bengali, Japanese, anything not written in English.',
  'Finish a book under 150 pages in a single sitting.',
  'Ask a friend for their all-time favourite book, read it, and tell them what you thought.',
  'Read one poem a night for the whole month.',
  'Try a genre you have never read. Tap Wildcard above if you need a push.',
  'Read a book set in the city or state where you live.',
  'Re-read a childhood favourite and notice what you missed the first time.',
  'Read a book from a prize shortlist, then guess whether it deserved to win.',
  'Swap one evening of scrolling a week for reading, and count the pages you gain.',
  'Listen to an audiobook on your commute or walks, and finish it by the end of the month.'
];

/* ---------- blocks (free version first, AI as an optional upgrade) ---------- */
async function bookOfDay(ai) {
  if (window.PUSTAK_DEMO) return ai ? DEMO_D.botd : DEMO_F.botd;
  return cached('disc:botd:' + today() + AK(ai), 30, () => viaAI(ai, async () => parseJSON(await aiCall(`Today is ${today()}. Pick ONE remarkable book as "book of the day" for a curious reader whose favourites are ${tasteLine()}. Rotate widely across eras, countries and genres (seed ${dseed()}). Not any of: ${avoidLine()}.
Return ONLY JSON: {"title":"","author":"","year":"","genre":"","hook":"2 vivid sentences about what it's about, no spoilers","special":"why it is remarkable, 1 sentence","praised":["2 things critics/readers praise"],"criticised":["1-2 common criticisms"],"hours":6,"format":"ebook|audiobook|both","readIf":"read it if you like ..."}`, { system: 'Return valid JSON only.', max: 900 })), freeBotd));
}
async function freeBotd() {
  const seed = dseed('botd'); const g = GENRES[seed % GENRES.length];
  let pool = [];
  try { pool = seed % 2 ? await olTrend('yearly', 80) : await olSubject(g[2], seed % 60, 30); } catch { }
  if (!pool.length) pool = await olTrend('monthly', 60);
  pool = dedupe(pool).filter(w => w.cover);
  for (const w of shuf(pool, seed).slice(0, 5)) {
    const wk = await olWork(w.key).catch(() => null); const hook = cleanDesc(wk && wk.description); if (hook.length < 60) continue;
    const subj = vibesOf([...(w.subjects || []), ...((wk && wk.subjects) || [])]);
    const reception = await wikiReception(w.title, w.author).catch(() => null);
    return { title: w.title, author: w.author, year: w.year, cover: w.cover, genre: seed % 2 ? 'Readers\' favourite this year' : g[0], hook, reception, readIf: subj.length ? `Read it if you like ${subj.join(', ')}.` : '' };
  }
  throw new Error('Could not reach Open Library right now (offline?)');
}
async function wildcard(kind, ai) {
  if (window.PUSTAK_DEMO) return !ai ? DEMO_F.wild : kind === 'opposite' ? DEMO_D.opposite : DEMO_D.wild[Math.floor(Math.random() * DEMO_D.wild.length)];
  const gi = Math.floor(Math.random() * GENRES.length); const g = GENRES[gi][0];
  const ask = kind === 'opposite' ? `My favourite books are ${tasteLine()}. Recommend ONE great book that is the complete OPPOSITE of my taste (different genre, tone and worldview) but that someone like me could still love.`
    : `Recommend ONE wonderful, surprising book from the genre "${g}", ideally from a country or era I may not know. My usual books are ${tasteLine()}; pick something totally different from them.`;
  return viaAI(ai, async () => parseJSON(await aiCall(`${ask} Not any of: ${avoidLine()}. Return ONLY JSON {"title":"","author":"","genre":"","why":"2 sentences: what it is and why it might surprise me","hours":6}`, { system: 'Return valid JSON only.', max: 500 })),
    async () => { const w = await freePick(GENRES[gi][2]); return { title: w.title, author: w.author, cover: w.cover, genre: `from the ${GENRES[gi][0].toLowerCase()} shelf` + (w.year ? ' · ' + w.year : ''), why: w.desc }; });
}
async function blindDate(ai) {
  if (window.PUSTAK_DEMO) return !ai ? DEMO_F.blind : DEMO_D.blind[Math.floor(Math.random() * DEMO_D.blind.length)];
  return viaAI(ai, async () => parseJSON(await aiCall(`Create a "blind date with a book" for a reader who likes ${tasteLine()}. Pick a beloved but not obvious book (not any of: ${avoidLine()}), seed ${Math.random().toString(36).slice(2, 7)}.
Return ONLY JSON {"vibes":["3 single evocative words"],"teaser":"2 mysterious sentences that hint at the story without naming people or places","title":"","author":"","genre":"","why":"1 sentence why it suits me","hours":6}`, { system: 'Return valid JSON only.', max: 500 })),
    async () => {
      const gi = Math.floor(Math.random() * GENRES.length); const w = await freePick(GENRES[gi][2], 100);
      return { vibes: vibesOf(w.subjects, GENRES[gi][0]), teaser: mask(cleanDesc(w.desc, 260), w.title, w.author), title: w.title, author: w.author, cover: w.cover, genre: `from the ${GENRES[gi][0].toLowerCase()} shelf`, why: w.year ? `First published ${w.year}.` : '' };
    });
}
async function trending() {
  if (window.PUSTAK_DEMO) return DEMO_D.trending;
  return cached('disc:trend:' + today(), 12, () => olTrend('weekly', 24));
}
async function nytLists() {
  if (!CFG.nytKey || window.PUSTAK_DEMO) return null;
  return cached('disc:nyt:' + today(), 12, async () => {
    const j = await getJSON(`https://api.nytimes.com/svc/books/v3/lists/overview.json?api-key=${encodeURIComponent(CFG.nytKey)}`);
    const want = ['combined-print-and-e-book-fiction', 'combined-print-and-e-book-nonfiction', 'advice-how-to-and-miscellaneous'];
    return (j.results.lists || []).filter(l => want.includes(l.list_name_encoded)).map(l => ({ name: l.display_name, books: l.books.map(b => ({ title: b.title.replace(/\b\w/g, c => c.toUpperCase()).replace(/\B\w+/g, w => w.toLowerCase()), author: b.author, why: `#${b.rank} · ${b.weeks_on_list ? b.weeks_on_list + ' weeks on the list · ' : ''}${b.description}`, cover: b.book_image || '' })) }));
  });
}
async function buzz(ai) {
  if (window.PUSTAK_DEMO) return ai ? DEMO_D.buzz : DEMO_F.buzz;
  return cached('disc:buzz:' + today() + AK(ai), 12, () => viaAI(ai, async () => {
    const r = await aiWeb(`Search the web for the books getting the most attention RIGHT NOW (this week/month, ${today()}): current bestseller lists (Amazon India, NYT), big new releases, award news and viral BookTok/Bookstagram picks, including India. Return ONLY JSON {"headline":"one sentence on what's happening in books right now","books":[{"title":"","author":"","why":"why it's getting attention, 1 sentence"}]} with 6-8 books.`);
    const j = parseJSON(r.text); j.sources = r.sources; return j;
  }, async () => {
    const [d, y] = await Promise.all([olTrend('daily', 18).catch(() => []), olTrend('yearly', 18).catch(() => [])]);
    if (!d.length && !y.length) throw new Error('Could not reach Open Library right now (offline?)');
    return { headline: 'What readers on Open Library are opening most, today and over the past year.', shelves: [['Hot today', d], ['Most read this year', y]], sources: [{ uri: 'https://openlibrary.org/trending/daily', title: 'Open Library trending' }] };
  }));
}
async function critics(ai) {
  if (window.PUSTAK_DEMO) return ai ? DEMO_D.critics : DEMO_F.critics;
  return cached('disc:critics:' + today() + AK(ai), 48, () => viaAI(ai, async () => {
    const r = await aiWeb(`Find two notable recent books (published in the last 2 years) based on current reviews: one that critics overwhelmingly LOVED and one that DIVIDED critics. Return ONLY JSON {"loved":{"title":"","author":"","praised":["2-3 points"],"criticised":["1 point"],"verdict":"1 sentence"},"divided":{"title":"","author":"","praised":["2 points"],"criticised":["2 points"],"verdict":"1 sentence"}}`);
    const j = parseJSON(r.text); j.sources = r.sources; return j;
  }, async () => {
    const pool = shuf((await olTrend('yearly', 40)).filter(w => w.author), dseed('crit')); const items = [];
    for (const w of pool.slice(0, 10)) { if (items.length >= 2) break; const rc = await wikiReception(w.title, w.author).catch(() => null); if (rc) items.push({ ...w, ...rc }); }
    if (!items.length) throw new Error('Could not reach Wikipedia right now (offline?)');
    return { items };
  }));
}
const AWARDS = [['Q160082', 'Booker Prize'], ['Q2052291', 'International Booker'], ['Q833633', 'Pulitzer (Fiction)'], ['Q18884', 'Women\'s Prize'], ['Q37922', 'Nobel Prize'], ['Q172582', 'Sahitya Akademi']];
async function awards(ai) {
  if (window.PUSTAK_DEMO) return ai ? DEMO_D.awards : DEMO_F.awards;
  return cached('disc:awards:' + today().slice(0, 7) + AK(ai), 24 * 10, () => viaAI(ai, async () => {
    const r = await aiWeb(`List the most recent winners of these book prizes: Booker Prize, International Booker Prize, Pulitzer Prize for Fiction, Nobel Prize in Literature (give the laureate's best-known book), JCB Prize for Literature, Sahitya Akademi Award (English), Crossword Book Award, Women's Prize for Fiction. Return ONLY JSON {"items":[{"prize":"","year":"","title":"","author":""}]}`);
    const j = parseJSON(r.text); j.sources = r.sources; return j;
  }, freeAwards));
}
async function freeAwards() {
  const q = `SELECT ?award ?workLabel ?authorLabel ?notableLabel ?year WHERE { VALUES ?award { ${AWARDS.map(a => 'wd:' + a[0]).join(' ')} } ?work p:P166 ?st. ?st ps:P166 ?award; pq:P585 ?t. BIND(YEAR(?t) AS ?year) FILTER(?year >= ${new Date().getFullYear() - 3}) OPTIONAL { ?work wdt:P50 ?author } OPTIONAL { ?work wdt:P800 ?notable } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } ORDER BY DESC(?year) LIMIT 400`;
  const j = await getJSON('https://query.wikidata.org/sparql?format=json&query=' + enc(q));
  const isQ = x => !x || /^Q\d+$/.test(x);
  const rows = j.results.bindings.map(b => ({ award: b.award.value.split('/').pop(), work: b.workLabel.value, author: (b.authorLabel || {}).value || '', notable: (b.notableLabel || {}).value || '', year: +b.year.value })).filter(r => !isQ(r.work));
  const items = [];
  for (const [id, name] of AWARDS) {
    const rs = rows.filter(r => r.award === id); if (!rs.length) continue;
    const y = Math.max(...rs.map(r => r.year)); const ry = rs.filter(r => r.year === y);
    const books = [...new Map(ry.filter(r => !isQ(r.author)).map(r => [r.work, r])).values()];
    if (books.length) { books.slice(0, id === 'Q172582' ? 2 : 1).forEach(r => items.push({ prize: name, year: y, title: r.work, author: r.author })); continue; }
    const notable = [...new Set(ry.map(r => r.notable).filter(x => !isQ(x)))].slice(0, 2);
    items.push({ prize: name, year: y, title: ry[0].work, author: '', note: notable.length ? 'author · try ' + notable.join(', ') : 'author' });
  }
  if (!items.length) throw new Error('No award data right now');
  return { items, sources: [{ uri: 'https://www.wikidata.org/wiki/Q160082', title: 'Wikidata' }] };
}
async function genreShelf(g) {
  const [name, , slug] = g;
  if (window.PUSTAK_DEMO) return { intro: GENRE_INTRO[name], items: DEMO_D.genre(name) };
  return cached('disc:genre:' + slug + (CFG.aiKey ? ':ai' : ''), 24 * 7, async () => {
    let items = [];
    try { items = await olSubject(slug, dseed(slug) % 40, 16); } catch { }
    let intro = GENRE_INTRO[name] || '';
    if (CFG.aiKey) { try { const j = parseJSON(await aiCall(`Give a "starter kit" for someone new to the genre "${name}". Return ONLY JSON {"intro":"1 inviting sentence about what makes this genre special","items":[{"title":"","author":"","why":"why it's a great first read, 1 sentence"}]} with 5 accessible, much-loved books.`, { system: 'Return valid JSON only.', max: 700 })); intro = j.intro || intro; items = [...j.items, ...items]; } catch { } }
    if (!items.length) throw new Error('offline');
    return { intro, items: items.map(({ key, subjects, year, ...r }) => r) };
  });
}
async function loveCorner(ai) {
  if (window.PUSTAK_DEMO) return ai ? DEMO_D.love : DEMO_F.love;
  if (!ai) { const n = dseed('love'); const m = new Date().getMonth(); return { trivia: TRIVIA[n % TRIVIA.length], fact: FACTS[dseed('fact') % FACTS.length], challenge: CHALLENGES[m % CHALLENGES.length] }; }
  if (!CFG.aiKey && !CFG.groqKey) throw new Error('needs a key');
  return cached('disc:love:' + today() + ':ai', 30, async () => parseJSON(await aiCall(`Seed ${dseed('love')}. Create a daily "love books more" corner. Return ONLY JSON {"trivia":{"q":"a fun literary trivia question","options":["4 options"],"answer":0,"explain":"1 sentence"},"fact":"one surprising, true fact about a famous book, author or the history of reading","challenge":"one playful reading challenge for this month (${today().slice(0, 7)})"}`, { system: 'Return valid JSON only. Facts must be accurate.', max: 600 })));
}

/* ---------- rendering ---------- */
function vibeCard(title, body, cls = '') { return `<div class="card dcard ${cls}">${title ? `<div class="small muted" style="margin-bottom:6px">${title}</div>` : ''}${body}</div>`; }
function srcLinks(list) { return list && list.length ? `<div class="small muted" style="margin-top:8px">Sources: ${list.map(s => `<a href="${esc(s.uri)}" target="_blank" rel="noopener">${esc(s.title || 'link')}</a>`).join(' · ')}</div>` : ''; }
function prosCons(p, c) { return `<div class="pc"><div><b style="color:var(--ok)">👍 Praised</b>${(p || []).map(x => `<div>• ${esc(x)}</div>`).join('')}</div><div><b style="color:var(--bad)">👎 Criticised</b>${(c || []).map(x => `<div>• ${esc(x)}</div>`).join('')}</div></div>`; }
function tapRec(r) { return `data-rec='${esc(JSON.stringify({ title: r.title, author: r.author || '', why: r.why || r.hook || '', hours: r.hours || '', format: r.format || '' }))}'`; }
function slot(id, title) { return `<div id="${id}">${title ? `<h3 style="margin-top:24px">${title}</h3>` : ''}<div class="card dcard"><span class="spin"></span></div></div>`; }
function fill(id, html) { const el = $('#' + id); if (el) { el.innerHTML = html; bindDisc(el); } }
function bindDisc(root) {
  $$('[data-rec]', root).forEach(x => x.onclick = e => { if (e.target.closest('a')) return; recSheet(JSON.parse(x.dataset.rec)); });
  bindRecs(root);
}
function aiNeeded(what) { return vibeCard('', `<div class="small">🤖 ${what} needs a free Gemini key. <button class="btn sm" onclick="go('settings')">Add key</button></div>`); }
function aiHead(t) { return `<div class="small" style="margin:14px 0 6px;color:var(--ac2);font-weight:600">🤖 ${t} <span class="muted" style="font-weight:400">· AI</span></div>`; }
function aiSlot(id) { return `<div id="${id}"></div>`; }
function aiFill(id, title, p, draw) { const el = $('#' + id); if (!el) return; if (!CFG.aiKey && !CFG.groqKey && !window.PUSTAK_DEMO) { if (p) p.catch(() => { }); el.innerHTML = aiHead(title) + aiNeeded(title); return; } el.innerHTML = aiHead(title) + vibeCard('', '<span class="spin"></span>'); p.then(x => fill(id, aiHead(title) + draw(x))).catch(e => fill(id, aiHead(title) + vibeCard('', `<div class="small">⚠ ${esc(e.message)} <a href="#" onclick="event.preventDefault();renderDiscover()">Try again</a></div>`))); }
function failCard(title, e) { return (title ? `<h3 style="margin-top:24px">${title}</h3>` : '') + vibeCard('', `<div class="small">⚠ ${esc(e && e.message || 'Could not load right now')}. <a href="#" onclick="event.preventDefault();renderDiscover()">Try again</a></div>`); }
function coverBox(b, w) { return `<div class="cover" style="width:${w}px;flex:none" data-ct="${esc(b.title)}" data-ca="${esc(b.author || '')}">${b.cover ? `<img src="${esc(b.cover)}" alt="" onerror="this.remove()" style="position:absolute;inset:0;z-index:1">` : ''}${botdCover(b)}</div>`; }
function said(rc) { return rc ? `<div class="said"><div class="small muted">🧐 What critics said</div><div style="font-size:13.5px;line-height:1.5;margin-top:4px">${esc(rc.text)}</div><a class="small" href="${esc(rc.url)}" target="_blank" rel="noopener">Read the full reception on Wikipedia ↗</a></div>` : ''; }

async function renderDiscover() {
  const el = $('#v-discover'); if (!el) return;
  const d = new Date(); const dateStr = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  el.innerHTML = `<div class="row" style="margin-top:8px"><div class="grow"><div class="small muted">${esc(dateStr)}</div><h2 style="margin:2px 0 0">✨ Discover</h2></div><button class="btn sm" id="dRef">↻ Fresh picks</button></div>
    ${slot('dBotd', '')}
    ${aiSlot('dBotdAI')}
    <h3 style="margin-top:24px">Surprise me</h3>
    <div class="dgrid"><button class="dtile" data-sp="wild"><b>🎲</b>Wildcard<span>a genre you never read</span></button><button class="dtile" data-sp="blind"><b>💌</b>Blind date<span>pick a book by its vibe</span></button><button class="dtile" data-sp="wheel"><b>🎡</b>Genre wheel<span>spin and explore</span></button><button class="dtile" data-sp="opposite"><b>🧭</b>Opposite of me<span>outside your bubble</span></button></div>
    <div class="opt" id="dSrc" style="margin-top:8px"><span class="small muted">Pick from:</span><button class="chip ${D.sAI ? '' : 'on'}" data-src="0">📚 Free sources</button><button class="chip ${D.sAI ? 'on' : ''}" data-src="1">🤖 AI, for my taste</button></div>
    <div id="dSurprise"></div>
    ${slot('dTrend', '🔥 Trending this week <span class="small muted" style="font-weight:400">· Open Library readers</span>')}
    <div id="dNyt"></div>
    ${slot('dBuzz', '📣 What\'s buzzing')}
    ${aiSlot('dBuzzAI')}
    <div class="opt" style="margin-top:10px">${[['Amazon.in bestsellers', 'https://www.amazon.in/gp/bestsellers/books'], ['Kindle bestsellers', 'https://www.amazon.in/gp/bestsellers/digital-text'], ['NYT best sellers', 'https://www.nytimes.com/books/best-sellers/'], ['Goodreads Choice', 'https://www.goodreads.com/choiceawards'], ['Audible.in top', 'https://www.audible.in/adblbestsellers']].map(([n, u]) => `<a class="chip" href="${u}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">${n} ↗</a>`).join('')}</div>
    ${slot('dCrit', '🧐 Critics\' corner')}
    ${aiSlot('dCritAI')}
    ${slot('dAward', '🏆 Award shelf')}
    ${aiSlot('dAwardAI')}
    <h3 style="margin-top:24px">Explore a category</h3>
    <div class="gchips">${GENRES.map((g, i) => `<button class="gchip ${D.genre === i ? 'on' : ''}" data-g="${i}"><span>${g[1]}</span>${esc(g[0])}</button>`).join('')}</div>
    <div id="dGenre"></div>
    <div id="dForYou"></div>
    ${slot('dLove', '💛 Love books more')}
    ${aiSlot('dLoveAI')}
    <p class="small muted" style="margin-top:20px">${window.PUSTAK_DEMO ? 'Preview: everything on this page is sample content. In your own copy it is live and refreshes daily, with no key or Drive needed. ' : 'Free sections use Open Library, Wikipedia and Wikidata and need no key. 🤖 AI sections use your Gemini key with live Google Search; check their sources for anything important. '}</p>`;
  $('#dRef', el).onclick = () => { for (const k of Object.keys(S.ai)) if (k.startsWith('disc:') && !k.startsWith('disc:awards')) delete S.ai[k]; D.blind = D.wild = null; saveState(); renderDiscover(); };
  $$('[data-sp]', el).forEach(b => b.onclick = () => surprise(b.dataset.sp));
  $$('[data-src]', el).forEach(b => b.onclick = () => { D.sAI = b.dataset.src === '1'; $$('[data-src]', el).forEach(x => x.classList.toggle('on', x === b)); });
  $$('[data-g]', el).forEach(b => b.onclick = () => { D.genre = +b.dataset.g; $$('[data-g]', el).forEach(x => x.classList.toggle('on', x === b)); showGenre(GENRES[D.genre]); });
  if (D.genre != null) showGenre(GENRES[D.genre]);
  // personal picks (from the For you engine)
  const fy = $('#dForYou'); const ai = S.ai['recs:all']; const own = upNext().slice(0, 4); const picks = ai ? dedupe(ai.x.sections.flatMap(s => dedupe(s.items).slice(0, 2))).slice(0, 8) : [];
  GROUPS.dfy = picks;
  fy.innerHTML = `<div class="row" style="margin-top:24px"><h3 class="grow" style="margin:0">🎯 Picked for you</h3><button class="btn sm" onclick="go('recs')">Moods, time & more ›</button></div>
    <div class="shelf" id="dFyShelf" style="margin-top:10px">${own.map(ownTile).join('')}${picks.map((r, i) => recTile(r, i, 'dfy')).join('')}</div>${!ai && CFG.aiKey ? '<div class="small muted">Open "Moods, time & more" once to get AI picks from your highlights.</div>' : !own.length && !picks.length ? '<div class="small muted">Read or listen to a few books and picks based on them will show up here.</div>' : ''}`;
  bindDisc(fy);
  if (!window.PUSTAK_DEMO) subjectRecs().then(list => { const more = dedupe(list).filter(r => !picks.some(p => normT(p.title) === normT(r.title))).slice(0, 10).map(r => ({ ...r, why: r.why.replace('subject: ', 'like your books: ') })); if (!more.length) return; GROUPS.dfy = [...picks, ...more]; const sh = $('#dFyShelf'); if (sh) { sh.innerHTML = own.map(ownTile).join('') + GROUPS.dfy.map((r, i) => recTile(r, i, 'dfy')).join(''); bindDisc(sh); } }).catch(() => { });

  const botdHTML = (b, label) => `<div class="card botd" ${tapRec(b)}><div class="small" style="color:var(--ac2)">${label} · ${esc(b.genre || '')}</div>
      <div class="row" style="align-items:flex-start;margin-top:8px">${coverBox(b, 92)}
      <div class="grow"><div style="font-size:19px;font-weight:800;line-height:1.2">${esc(b.title)}</div><div class="muted small">${esc(b.author)}${b.year ? ' · ' + esc(b.year) : ''}${b.hours ? ' · ~' + b.hours + ' h' : ''}</div>
      <div style="margin-top:8px;font-size:14px;line-height:1.5">${esc(b.hook)}</div></div></div>
      ${b.special ? `<div class="small" style="margin-top:10px"><b>Why it's special:</b> ${esc(b.special)}</div>` : ''}${b.praised ? prosCons(b.praised, b.criticised) : said(b.reception)}
      <div class="small muted" style="margin-top:8px">${esc(b.readIf || '')}</div></div>`;
  bookOfDay(false).then(b => fill('dBotd', botdHTML(b, '📅 Book of the day'))).catch(e => fill('dBotd', failCard('', e)));
  aiFill('dBotdAI', 'Picked for your taste today', bookOfDay(true), b => botdHTML(b, '🤖 AI book of the day').replace('card botd', 'card botd ai'));
  trending().then(list => { GROUPS.trend = dedupe(list); fill('dTrend', `<h3 style="margin-top:24px">🔥 Trending this week <span class="small muted" style="font-weight:400">· Open Library readers</span></h3><div class="shelf">${GROUPS.trend.map((r, i) => recTile(r, i, 'trend')).join('')}</div>`); })
    .catch(() => fill('dTrend', ''));
  nytLists().then(lists => { if (!lists) return; fill('dNyt', lists.map((l, k) => { GROUPS['nyt' + k] = l.books; return `<h3 style="margin-top:24px">🗽 NYT · ${esc(l.name)}</h3><div class="shelf">${l.books.map((r, i) => recTile(r, i, 'nyt' + k)).join('')}</div>`; }).join('')); }).catch(() => { });
  const buzzHTML = (b, g) => { const shelves = b.shelves || [['', b.books]]; return `${vibeCard('', `<div>${esc(b.headline)}</div>${srcLinks(b.sources)}`)}${shelves.map(([t, list], k) => { GROUPS[g + k] = dedupe(list); return `${t ? `<div class="small muted" style="margin:12px 0 4px">${esc(t)}</div>` : ''}<div class="shelf" style="margin-top:${t ? 0 : 10}px">${GROUPS[g + k].map((r, i) => recTile(r, i, g + k)).join('')}</div>`; }).join('')}`; };
  buzz(false).then(b => fill('dBuzz', `<h3 style="margin-top:24px">📣 What's buzzing</h3>` + buzzHTML(b, 'buzz'))).catch(e => fill('dBuzz', failCard("📣 What's buzzing", e)));
  aiFill('dBuzzAI', 'Live book news from the web', buzz(true), b => buzzHTML(b, 'buzzai'));
  const critHTML = c => (c.items
      ? `<div class="dpair">${c.items.map(x => `<div class="card dcard" ${tapRec({ title: x.title, author: x.author, why: x.text })}><div class="row" style="align-items:flex-start">${coverBox(x, 56)}<div class="grow"><div style="font-weight:800">${esc(x.title)}</div><div class="small muted">${esc(x.author)}${x.year ? ' · ' + x.year : ''}</div></div></div>${said(x)}</div>`).join('')}</div>`
      : `<div class="dpair">${[['❤️ Critics loved', c.loved], ['⚖️ Critics divided', c.divided]].map(([t, x]) => `<div class="card dcard" ${tapRec({ title: x.title, author: x.author, why: x.verdict })}><div class="small muted">${t}</div><div class="row" style="align-items:flex-start;margin-top:4px">${coverBox(x, 56)}<div class="grow"><div style="font-weight:800">${esc(x.title)}</div><div class="small muted">${esc(x.author)}</div></div></div>${prosCons(x.praised, x.criticised)}<div class="small" style="margin-top:6px"><i>${esc(x.verdict)}</i></div></div>`).join('')}</div>${srcLinks(c.sources)}`);
  critics(false).then(c => fill('dCrit', `<h3 style="margin-top:24px">🧐 Critics' corner</h3>` + critHTML(c))).catch(e => fill('dCrit', failCard("🧐 Critics' corner", e)));
  aiFill('dCritAI', 'Loved vs divided: recent reviews', critics(true), critHTML);
  const awardHTML = (a, g) => { GROUPS[g] = a.items.map(x => ({ title: x.title, author: x.author, why: `🏆 ${x.prize} ${x.year}${x.note ? ' · ' + x.note : ''}` })); return `<div class="shelf">${GROUPS[g].map((x, i) => recTile(x, i, g)).join('')}</div>${srcLinks(a.sources)}`; };
  awards(false).then(a => fill('dAward', `<h3 style="margin-top:24px">🏆 Award shelf</h3>` + awardHTML(a, 'award'))).catch(e => fill('dAward', failCard('🏆 Award shelf', e)));
  aiFill('dAwardAI', 'More prizes: JCB, Crossword & others', awards(true), a => awardHTML(a, 'awardai'));
  loveCorner(false).then(l => drawLove(l, 'dLove')).catch(e => fill('dLove', failCard('💛 Love books more', e)));
  if (!CFG.aiKey && !CFG.groqKey && !window.PUSTAK_DEMO) aiFill('dLoveAI', 'Bonus trivia', null, null); else loveCorner(true).then(l => drawLove(l, 'dLoveAI')).catch(e => fill('dLoveAI', aiHead('Bonus trivia') + vibeCard('', '⚠ ' + esc(e.message))));
}
function botdCover(b) { const h = hash(b.title) % 360; return `<div class="gen" style="background:linear-gradient(150deg,hsl(${h} 55% 38%),hsl(${(h + 50) % 360} 60% 20%))"><div class="t" style="font-size:12px">${esc(b.title)}</div><div class="a">${esc(b.author)}</div></div>`; }
function drawLove(l, id) {
  D.ans = D.ans || {}; const t = l.trivia; const a = D.ans[id];
  fill(id, `${id === 'dLove' ? '<h3 style="margin-top:24px">💛 Love books more</h3>' : aiHead('Bonus trivia, fact & challenge')}
    ${vibeCard('🧩 Trivia of the day', `<div style="font-weight:600">${esc(t.q)}</div><div class="opt" style="margin-top:8px">${t.options.map((o, i) => `<button class="chip ${a != null ? (i === t.answer ? 'on' : i === a ? 'bad' : '') : ''}" data-ans="${i}">${esc(o)}</button>`).join('')}</div>${a != null ? `<div class="small" style="margin-top:6px">${a === t.answer ? '🎉 Correct! ' : '❌ Not quite. '}${esc(t.explain)}</div>` : ''}`)}
    ${vibeCard('💡 Did you know?', `<div>${esc(l.fact)}</div>`)}
    ${vibeCard('🎯 This month\'s challenge', `<div>${esc(l.challenge)}</div><a href="#" class="small" onclick="event.preventDefault();go('challenges')">🏆 See your daily, weekly and monthly challenges ›</a>`)}`);
  $$('[data-ans]', $('#' + id)).forEach(b => b.onclick = () => { if (D.ans[id] == null) { D.ans[id] = +b.dataset.ans; if (window.logEv) logEv('trivia'); drawLove(l, id); } });
}
async function surprise(kind) {
  const box = $('#dSurprise'); box.innerHTML = vibeCard('', '<span class="spin"></span> Finding something unexpected…');
  if (kind === 'wheel') return spinWheel();
  try {
    if (kind === 'blind') {
      const b = D.blind = await blindDate(D.sAI); D.reveal = false;
      const draw = () => { box.innerHTML = `<div class="card blind">${D.reveal ? `<div class="small muted">Your blind date is…</div><div style="font-size:20px;font-weight:800;margin-top:4px">${esc(b.title)}</div><div class="muted">${esc(b.author)} · ${esc(b.genre)}${b.hours ? ' · ~' + b.hours + ' h' : ''}</div><div class="row" style="align-items:flex-start;margin-top:10px">${coverBox(b, 84)}<div class="small grow">${esc(b.why)}</div></div><div class="row" style="margin-top:10px"><button class="btn sm pri" id="bdMore">Save / find it</button><button class="btn sm" id="bdAgain">💌 Another date</button></div>`
        : `<div class="small muted">💌 Blind date with a book</div><div class="vibes">${b.vibes.map(v => `<span>${esc(v)}</span>`).join('')}</div><div style="font-style:italic;line-height:1.55;margin-top:10px">“${esc(b.teaser)}”</div><button class="btn pri" id="bdRev" style="margin-top:12px;width:100%">Reveal the book</button>`}</div>`;
        const r = $('#bdRev'); if (r) r.onclick = () => { D.reveal = true; draw(); };
        const m = $('#bdMore'); if (m) m.onclick = () => recSheet(b); const ag = $('#bdAgain'); if (ag) ag.onclick = () => surprise('blind'); if (D.reveal) recCovers(box); };
      draw(); return;
    }
    const w = await wildcard(kind, D.sAI);
    box.innerHTML = `<div class="card dcard" ${tapRec(w)}><div class="small" style="color:var(--ac2)">${D.sAI ? '🤖 ' : ''}${kind === 'opposite' ? '🧭 The opposite of your usual' : '🎲 Wildcard'} · ${esc(w.genre || '')}</div><div class="row" style="align-items:flex-start;margin-top:6px">${coverBox(w, 84)}<div class="grow"><div style="font-size:18px;font-weight:800">${esc(w.title)}</div><div class="muted small">${esc(w.author)}${w.hours ? ' · ~' + w.hours + ' h' : ''}</div><div style="margin-top:8px;font-size:14px;line-height:1.5">${esc(w.why)}</div></div></div><div class="small muted" style="margin-top:8px">Tap to save it or find it · <a href="#" id="wAgain">another one</a></div></div>`;
    bindDisc(box); $('#wAgain').onclick = e => { e.preventDefault(); e.stopPropagation(); surprise(kind); };
  } catch (e) {
    box.innerHTML = D.sAI && !CFG.aiKey ? aiNeeded('AI surprises') : vibeCard('', '⚠ ' + esc(e.message));
  }
}
function spinWheel() {
  const box = $('#dSurprise'); const n = 12; const pick = GENRES.slice().sort(() => Math.random() - 0.5).slice(0, n);
  const seg = 360 / n; const win = Math.floor(Math.random() * n);
  const grad = pick.map((g, i) => `hsl(${i * 30} 65% ${i % 2 ? 42 : 52}%) ${i * seg}deg ${(i + 1) * seg}deg`).join(',');
  box.innerHTML = `<div class="card dcard" style="text-align:center"><div class="wheelWrap"><div class="pointer">▼</div><div class="wheel" id="whl" style="background:conic-gradient(${grad})">${pick.map((g, i) => `<span style="transform:rotate(${i * seg + seg / 2}deg) translateY(-104px)">${g[1]}</span>`).join('')}</div></div><div id="whlRes" class="small muted" style="margin-top:10px">Spinning…</div></div>`;
  const turns = 5 * 360 + (360 - (win * seg + seg / 2));
  requestAnimationFrame(() => { const w = $('#whl'); w.style.transition = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'transform 3.2s cubic-bezier(.15,.8,.2,1)'; w.style.transform = `rotate(${turns}deg)`; });
  setTimeout(() => { const g = pick[win]; $('#whlRes').innerHTML = `<b style="font-size:18px;color:var(--tx)">${g[1]} ${esc(g[0])}</b>`; D.genre = GENRES.indexOf(g); $$('[data-g]').forEach(x => x.classList.toggle('on', +x.dataset.g === D.genre)); showGenre(g); }, 3300);
}
async function showGenre(g) {
  const box = $('#dGenre'); box.innerHTML = vibeCard('', `<span class="spin"></span> Gathering ${esc(g[0])} books…`);
  try {
    const s = await genreShelf(g); GROUPS.genre = dedupe(s.items);
    box.innerHTML = `<h3 style="margin-top:18px">${g[1]} ${esc(g[0])}</h3>${s.intro ? `<div class="small muted" style="margin-bottom:8px">${esc(s.intro)}</div>` : ''}<div class="shelf">${GROUPS.genre.map((r, i) => recTile(r, i, 'genre')).join('')}</div>`;
    bindDisc(box); box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (e) { box.innerHTML = vibeCard('', 'Could not load this category (offline?).'); }
}
const _renderViewD = renderView;
window.renderView = function (v) { if (v === 'discover') return renderDiscover(); return _renderViewD(v); };

/* ---------- preview samples (real, well-known books; nothing here is live) ---------- */
const DEMO_D = {
  botd: { title: 'Shantaram', author: 'Gregory David Roberts', year: '2003', genre: 'Adventure · Mumbai', hook: 'An escaped convict lands in Bombay with a fake passport and is pulled into slum clinics, mafia councils and the city\'s fierce kindness. A huge, sweeping story about losing yourself and being found by a place.', special: 'Few novels capture Mumbai\'s chaos and warmth with this much love.', praised: ['Immersive, vivid portrait of Mumbai', 'Unforgettable characters like Prabaker'], criticised: ['Very long, and the prose can be overwrought'], hours: 43, format: 'both', readIf: 'Read it if you like big journeys, India through new eyes, and stories about second chances.' },
  wild: [{ title: 'The Hitchhiker\'s Guide to the Galaxy', author: 'Douglas Adams', genre: 'Comic science fiction', why: 'Earth is demolished for a space bypass in the first chapter, and it gets sillier and smarter from there. A total change from habit books, and a lot of fun.', hours: 6 }, { title: 'The Name of the Rose', author: 'Umberto Eco', genre: 'Historical mystery', why: 'A murder mystery in a medieval monastery, built around a forbidden library. Brainy, atmospheric and nothing like your shelf.', hours: 20 }, { title: 'Persepolis', author: 'Marjane Satrapi', genre: 'Graphic memoir', why: 'A girl growing up during the Iranian revolution, told in striking black-and-white comics. You can finish it in an evening.', hours: 3 }],
  opposite: { title: 'One Hundred Years of Solitude', author: 'Gabriel García Márquez', genre: 'Magical realism', why: 'No systems and no lessons: seven generations of one family, ghosts, yellow butterflies and rain that lasts years. The furthest thing from a productivity book, and that\'s the point.', hours: 15 },
  blind: [{ vibes: ['salt', 'obsession', 'silence'], teaser: 'An old man, a small boat and a fish too big to bring home. Some battles are won only in the telling.', title: 'The Old Man and the Sea', author: 'Ernest Hemingway', genre: 'Classic novella', why: 'Short, quiet and deep, like the calm stories you enjoy.', hours: 2.5 }, { vibes: ['letters', 'island', 'potato peel'], teaser: 'A writer starts answering a stranger\'s letter and ends up adopting a whole island\'s worth of secrets from the war.', title: 'The Guernsey Literary and Potato Peel Pie Society', author: 'Mary Ann Shaffer & Annie Barrows', genre: 'Epistolary fiction', why: 'You loved letters in The Monsoon Letters; this is a whole novel of them.', hours: 8 }],
  trending: [{ title: 'Atomic Habits', author: 'James Clear', why: 'evergreen self-help' }, { title: 'The Psychology of Money', author: 'Morgan Housel', why: 'money & behaviour' }, { title: 'Ikigai', author: 'Héctor García', why: 'Japanese life philosophy' }, { title: 'It Ends with Us', author: 'Colleen Hoover', why: 'BookTok favourite' }, { title: 'Project Hail Mary', author: 'Andy Weir', why: 'science-fiction hit' }, { title: 'The Midnight Library', author: 'Matt Haig', why: 'what-if fiction' }],
  buzz: { headline: 'Sample: in your own copy, this card shows what is actually topping bestseller lists and book news this week, with links to its sources.', books: [{ title: 'Tomorrow, and Tomorrow, and Tomorrow', author: 'Gabrielle Zevin', why: 'Sample pick: friendship and video games' }, { title: 'Fourth Wing', author: 'Rebecca Yarros', why: 'Sample pick: fantasy romance phenomenon' }, { title: 'The Covenant of Water', author: 'Abraham Verghese', why: 'Sample pick: Kerala family saga' }], sources: [] },
  critics: { loved: { title: 'The Covenant of Water', author: 'Abraham Verghese', praised: ['Rich, generous storytelling set in Kerala', 'Medicine and family woven together'], criticised: ['Its length tests some readers'], verdict: 'Sample: a big-hearted epic most critics adored.' }, divided: { title: 'Intermezzo', author: 'Sally Rooney', praised: ['Sharp emotional intelligence', 'Brothers drawn with tenderness'], criticised: ['Experimental style split readers', 'Slow plot'], verdict: 'Sample: loved by fans of quiet character novels, frustrating for others.' }, sources: [] },
  awards: { items: [{ prize: 'Sample · Booker Prize', year: '', title: 'Prophet Song', author: 'Paul Lynch' }, { prize: 'Sample · JCB Prize', year: '', title: 'Fire Bird', author: 'Perumal Murugan' }, { prize: 'Sample · Nobel (author)', year: '', title: 'The Vegetarian', author: 'Han Kang' }, { prize: 'Sample · Sahitya Akademi', year: '', title: 'Requiem in Raga Janki', author: 'Neelum Saran Gour' }], sources: [] },
  genre: name => [{ title: `A great ${name} starter`, author: 'Sample author', why: 'In your own copy this shelf comes from Open Library and AI picks.' }, { title: 'Another classic pick', author: 'Sample author', why: 'Tap to see how saving and finding works.' }],
  love: { trivia: { q: 'Which Indian epic is, by most counts, the longest poem ever written?', options: ['Ramayana', 'Mahabharata', 'Gita Govinda', 'Shakuntala'], answer: 1, explain: 'The Mahabharata runs to roughly 100,000 shlokas (couplets) in its longest versions.' }, fact: 'Premchand wrote some 300 short stories, and wrote under the pen name "Nawab Rai" before switching to "Premchand".', challenge: 'Read one book this month by an author from a country you\'ve never visited.' }
};
// preview samples for the free (no-key) sections
const DEMO_F = {
  botd: { title: 'The Old Man and the Sea', author: 'Ernest Hemingway', year: 1952, genre: 'Readers\' favourite this year', hook: 'An ageing Cuban fisherman goes 84 days without a catch, then hooks a giant marlin far out in the Gulf Stream. A short, quiet story about pride, endurance and losing well.', reception: { text: 'Sample: in your own copy this box quotes a few lines from the book\'s Wikipedia "Reception" section. For this book that covers its warm reviews in 1952, the 1953 Pulitzer Prize, and its part in Hemingway\'s 1954 Nobel Prize.', url: 'https://en.wikipedia.org/wiki/The_Old_Man_and_the_Sea' }, readIf: 'Read it if you like the sea, fishing, cuba.' },
  wild: { title: 'Persepolis', author: 'Marjane Satrapi', genre: 'from the graphic novels shelf · 2000', why: 'A girl grows up in Tehran during the Islamic Revolution and the war with Iraq, told in bold black-and-white comics. Funny, angry and moving, and you can finish it in an evening.' },
  blind: { vibes: ['ghost stories', 'legends', 'autumn'], teaser: 'A nervous, superstitious schoolteacher courts a rich farmer\'s daughter in a sleepy valley, until one night a rider without a head comes after him.', title: 'The Legend of Sleepy Hollow', author: 'Washington Irving', genre: 'from the horror shelf', why: 'First published 1820.' },
  buzz: { headline: 'Sample: what readers on Open Library are opening most, today and over the past year.', shelves: [['Hot today', [{ title: 'Atomic Habits', author: 'James Clear', why: 'first published 2016' }, { title: 'Project Hail Mary', author: 'Andy Weir', why: 'first published 2021' }, { title: 'The Midnight Library', author: 'Matt Haig', why: 'first published 2020' }]], ['Most read this year', [{ title: 'The Psychology of Money', author: 'Morgan Housel', why: 'first published 2020' }, { title: 'Ikigai', author: 'Héctor García', why: 'first published 2016' }, { title: 'It Ends with Us', author: 'Colleen Hoover', why: 'first published 2016' }]]], sources: [{ uri: 'https://openlibrary.org/trending/daily', title: 'Open Library trending' }] },
  critics: { items: [{ title: 'The Covenant of Water', author: 'Abraham Verghese', year: 2023, text: 'Sample: reviews were mostly positive, Oprah picked it for her book club, and it was one of the most borrowed library books in the US in 2023.', url: 'https://en.wikipedia.org/wiki/The_Covenant_of_Water' }, { title: 'Project Hail Mary', author: 'Andy Weir', year: 2021, text: 'Sample: in your own copy, a few lines from this book\'s Wikipedia reception section appear here, with a link to read more.', url: 'https://en.wikipedia.org/wiki/Project_Hail_Mary' }] },
  awards: { items: [{ prize: 'Booker Prize', year: 2026, title: 'The End of Everything', author: 'M. John Harrison' }, { prize: 'International Booker', year: 2026, title: 'Taiwan Travelogue', author: 'Yang Shuang-zi' }, { prize: 'Women\'s Prize', year: 2025, title: 'The Persians', author: 'Sanam Mahloudji' }, { prize: 'Nobel Prize', year: 2025, title: 'László Krasznahorkai', author: '', note: 'author · try Satantango' }], sources: [{ uri: 'https://www.wikidata.org/wiki/Q160082', title: 'Wikidata' }] },
  love: { trivia: TRIVIA[1], fact: FACTS[2], challenge: CHALLENGES[5] }
};
