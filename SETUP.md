# Pustak setup guide (about 20 minutes, one time only)

Pustak is a web app that installs on your Android phone and laptop like a normal app. Your books stay in your Google Drive. The app streams them, and saves your place, highlights and stats in a hidden file in the same Drive, so phone and laptop always match.

You need to do three things once:

1. Put the app online (free, on GitHub Pages)
2. Create a Google "Client ID" so the app is allowed to read your Drive
3. Open the app, connect Drive, pick your Books folder

---

## Quick test on your laptop (5 minutes, before Step 1)

1. Unzip `pustak.zip`.
2. Double-click **Start Pustak (Windows).bat** (on Mac/Linux, run `start-pustak-mac-linux.sh`). Your browser opens `http://localhost:8000`. Keep the black window open while testing.
   - If it says Python is missing, install it free from python.org (tick **"Add python.exe to PATH"**) and run it again.
3. You can use it straight away with books on this laptop (＋ Add books, or drag files onto the window) and with your Gemini key (⚙ → AI).
4. To test **Google Drive** too: do Step 2 below, and in the Client ID's **Authorised JavaScript origins** add **`http://localhost:8000`** (alongside your GitHub address). Then ⚙ → paste the Client ID → Connect Drive.

Everything you set up here (Client ID, AI key) also works when you move to GitHub Pages; only the address changes.

## Step 1: Put the app online (GitHub Pages, free)

1. Go to **github.com** and sign up (free), or sign in.
2. Click **+** (top right) → **New repository**.
   - Name: `pustak`
   - Choose **Public**. Pages is free for public repos. Only the app code is public; your books never leave your Drive.
   - Click **Create repository**.
3. On the new repo page, click **uploading an existing file**.
4. Unzip `pustak.zip` on your laptop. Drag **everything inside the `pustak` folder** into the upload box: `index.html`, `app.js`, `reader.js`, `ai.js`, `sw.js`, `manifest.webmanifest`, and the `icons` and `vendor` folders. Then click **Commit changes**.
5. Go to **Settings → Pages**. Under "Branch", choose **main** and **/ (root)**, then click **Save**.
6. Wait 1–2 minutes. Your app is now at:
   **`https://YOUR-GITHUB-USERNAME.github.io/pustak/`**

> To update the app later, upload the changed files the same way. The app picks up the new version the next time you open it.

---

## Step 2: Create your Google Client ID (free)

1. Go to **console.cloud.google.com** and sign in with the Google account that has your books.
2. At the top, click the project picker → **New project** → name it `Pustak` → **Create**. Make sure it is selected.
3. Turn on the Drive API: go to **APIs & Services → Library**, search **Google Drive API**, and click **Enable**.
4. Set up the sign-in screen: go to **APIs & Services → OAuth consent screen** (it may be called **Google Auth Platform**) and click **Get started**.
   - App name: `Pustak`
   - Support email: your email
   - Audience: **External**
   - Contact email: your email → **Create**
5. Add yourself as a tester: go to **Audience → Test users → Add users**, type your Gmail address, and click **Save**. Add Nihal's or your wife's address too if they'll use it with their own Drive.
6. Create the Client ID: go to **Clients** (or **Credentials → Create credentials → OAuth client ID**).
   - Application type: **Web application**
   - Name: `Pustak web`
   - **Authorised JavaScript origins → Add URI:** `https://YOUR-GITHUB-USERNAME.github.io`
     (no `/pustak` at the end and no slash at the end)
   - Click **Create**.
7. Copy the **Client ID**. It looks like `1234567890-abc123.apps.googleusercontent.com`.

> When you sign in, Google will say **"Google hasn't verified this app"**. That's normal for a personal app. Click **Advanced → Go to Pustak (unsafe)**. It's your own app. It gets **read-only** access to your existing Drive files, permission to **add new files** (only for books you import through the app, which go into a "Pustak Imports" folder), and its own hidden app folder for saving progress. It cannot change or delete your other files.

---

## Step 3: Organise your Drive folder

Create one folder in Google Drive, for example **`Books`**, and put everything inside it. Sub-folders are fine.

```
Books/
├── Audiobooks/
│   ├── James Clear - Atomic Habits/      ← one folder per audiobook
│   │   ├── 01 Introduction.mp3           ← files are the chapters (sorted by name)
│   │   ├── 02 The Fundamentals.mp3
│   │   └── cover.jpg                     ← optional cover
│   └── Deep Work.m4b                     ← or a single .m4b file
└── Ebooks/
    ├── Atomic Habits - James Clear.epub  ← "Title - Author" works best
    └── Deep Work - Cal Newport.pdf
```

- **Audiobook folders:** name them "Author - Title".
- **Ebook files:** name them "Title - Author". For EPUBs, the real title and author are read from the book when you first open it.
- **Read along:** give the audiobook and the ebook the **same title**. The player's "Read along" button then opens the ebook, and AI recaps of the audiobook use the real ebook text.
- **Fixing names:** you can fix any title, author or cover inside the app. Long-press a book → edit.

---

## Step 4: Open and install the app

**On your Android phone:**
1. Open `https://YOUR-GITHUB-USERNAME.github.io/pustak/` in **Chrome**.
2. Go to **Settings** (bottom right), paste the **Client ID**, and tap **Connect Drive**.
3. Choose your **Books** folder. The library scans automatically.
4. Chrome menu (⋮) → **Add to Home screen / Install app**. Pustak now opens full-screen from your home screen.

**On your laptop:**
1. Open the same address in **Chrome** or **Edge**.
2. Click the install icon in the address bar (or menu → "Install Pustak").
3. Go to Settings → paste the same Client ID → Connect. Your progress from the phone shows up within a few seconds.

---

## Step 5: Turn on AI (optional, free tier available)

1. Go to **aistudio.google.com** → **Get API key** → **Create API key**.
2. In Pustak, go to **Settings → AI**, paste the key, and tap **Save**, then **Test**.
3. The default model is `gemini-2.5-flash`. If Google retires it, type a current model name from AI Studio.
4. Alternatives: choose **OpenAI-compatible** and use Groq (`https://api.groq.com/openai/v1`), OpenRouter (`https://openrouter.ai/api/v1`), or OpenAI.

**Book covers:** long-press a book → 🎨 Cover Studio. *Design* works offline. *Find online* searches Open Library and Google Books (free, no key). *AI artwork* uses the Gemini image model `gemini-2.5-flash-image` with the same key; image generation may need billing switched on for your key. Settings → Covers can fix every book without a cover at once. Covers you change sync to your other devices.

**Real covers automatically:** any book without its own cover (PDFs, audiobooks without cover.jpg, linked Kindle/Audible books) gets its real published cover from Open Library or Google Books, matched by title and author. EPUBs keep the cover inside the file, and covers you set in Cover Studio are never replaced. Turn this off in Settings → Covers. Recommendation, Discover and Find tiles show real covers too; a designed cover only appears when no real one exists.

The key is stored only on that device. It is not synced. Enter it on each device where you want AI.

**AI features:**
- Recap so far (no spoilers), plus a "Welcome back" recap when you return after a few days
- Chapter summary and detailed notes
- Ask the book (answers only from what you've read)
- X-Ray (characters, people and terms)
- Key ideas → action points, and flashcards
- Find quotable lines → one tap makes an Instagram post
- Explain a highlighted passage, with a Hindi line
- Weekly digest with caption ideas
- Caption and hashtags in the quote card maker

---

## Adding books from your phone or laptop

You don't have to use the Drive website to add books. In the app, tap **＋** (top right) or **＋ Add** in the Library:

- **Choose files:** EPUB, PDF, MP3, M4B, or a **ZIP** of an audiobook folder. You can also choose a whole folder.
- **Save to Google Drive:** the files are uploaded to a **"Pustak Imports"** folder in your Drive, and the book appears on all your devices. Big audiobooks upload in pieces, so a weak connection won't make you start over.
- **Save to This device only:** kept inside the app on that phone or laptop, and works offline. Good for books you don't want in Drive.
- You can fix the title and author before importing. Books already in your library are flagged and left unticked.
- **Laptop:** drag files or folders onto the app window.
- **Android:** once the app is installed (Step 4), open a book in WhatsApp, Telegram or Files → **Share → Pustak**.
- **Kindle highlights:** connect your Kindle to the laptop by USB, open `documents/My Clippings.txt`, and import it (＋ → Import Kindle highlights). Highlights and notes go into the Quotes tab, ready to turn into posts.

> If you connected Drive before this feature existed, tap Settings → **Disconnect**, then **Connect Drive** again, so Google asks for the new "add files" permission.

## ✨ Discover tab

Open it with a blank mind. **It works without any key and without Drive**, using free sources: Open Library, Wikipedia and Wikidata. Each day you get:
- a **Book of the day**, with a real cover, what it's about, and what critics said (from the book's Wikipedia "Reception" section, with a link)
- **Surprise me**: Wildcard, Blind date (vibes and a teaser with the title hidden), Genre wheel and Opposite of me
- **Trending this week**, plus **What's buzzing** (hot today and most read this year on Open Library)
- **Critics' corner**: reviews of popular books, quoted from Wikipedia with links
- **Award shelf**: the latest Booker, International Booker, Pulitzer (Fiction), Women's Prize, Nobel and Sahitya Akademi winners, from Wikidata
- 24 categories to explore, each with a short intro
- picks based on the books you've read
- trivia, a "did you know?" fact and a monthly challenge

**AI sections (with a free Gemini key):** these sit right under the free ones, marked 🤖, so you get both:
- 🤖 **AI book of the day**, picked for your taste, with what critics praised and criticised
- 🤖 **Live book news**: what's buzzing on bestseller lists, new releases and BookTok, from live Google Search, with sources
- 🤖 **Loved vs divided**: one recent book critics loved and one that split them
- 🤖 **More prizes**: JCB, Crossword, Sahitya Akademi (English) and others
- 🤖 **Bonus trivia**, fact and challenge
- **Surprise me** has a switch: *📚 Free sources* or *🤖 AI, for my taste*

Without a key, each 🤖 section shows an "Add key" button and the free sections work as normal.

**↻ Fresh picks** refreshes everything. Optional: add a free **New York Times Books API key** (developer.nytimes.com → create an app → enable the Books API) in Settings → AI to see the NYT bestseller lists. Settings now sits behind the ⚙ button in the top bar.

## Free AI without Google billing (Groq)

If Gemini says your credits have run out, or you don't want to set up Google billing, use **Groq**. It's free, very fast and needs no card:
1. Go to https://console.groq.com, sign in with Google, then open **API Keys → Create API Key**. Copy the key (starts with `gsk_`).
2. In Pustak: ⚙ Settings → AI → Provider **Groq**, paste the key, leave the model as `llama-3.3-70b-versatile`, then Save and Test.

**Or keep Gemini and add Groq as a backup:** leave Provider on Gemini and paste the Groq key in **Backup: free Groq key**. Pustak uses Gemini first and switches to Groq by itself when Gemini fails.

With Groq, the live-news sections in Discover answer from the AI's own knowledge instead of a live Google search, and say so under each one.

## 🏆 Challenges

Every day, week and month you get 3 fresh challenges: 2 that track themselves and 1 you tick off yourself. Open them from the card on **Home** or **Stats**, or from Discover.
- **Daily** ideas: hit your daily goal, read 15 minutes, listen 20 minutes, highlight 2 lines, save a new word, read before 9 am or after 9 pm, spend time in 2 books, answer the Discover trivia, make a quote post, read a page aloud.
- **Weekly** ideas: read on 5 of 7 days, finish a book, 10 highlights, 5 new words, 3 different books, 2 hours of listening, 3 perfect days, start a book from a new genre.
- **Monthly** ideas: finish 2 or 4 books, read on 20 days, 30 highlights, 20 words, 5 different books, 2 audiobooks, a translated book, a book from before you were born.

**How completion works:** progress bars fill in by themselves from your reading and listening time, finished books, highlights, saved words, quote posts and Discover trivia. You get a pop-up the moment one is done. Challenges you do away from the app ("tell someone…") have a **✓ Mark done** button. You can **↻ Swap** one challenge per day, week and month. Time targets follow your daily goal (Stats → Daily goal).

**Your record:** points (10 daily, 30 weekly, 100 monthly, plus a bonus for finishing all 3), levels from *Page Turner* to *Literary Legend*, a day streak, a perfect-day streak, and history dots for the last 14 days, 8 weeks and 6 months, with a list of past challenges and what you did. Everything syncs across devices with Drive.

## Finding free books (Find tab)

Search **Project Gutenberg**, **Open Library / Internet Archive**, the **Digital Library of India** (lots of Hindi) and **LibriVox** (free audiobooks) together. Tap **＋ EPUB / PDF / Audiobook** to download straight into your library (Drive or this device), or **⬇** for the direct link. Only legal sources are searched: public-domain and openly licensed books. In India, copyright generally lasts 60 years after the author's death, so free books are mostly older classics. If a site doesn't allow a direct download into the app, it opens in a new tab: save the file, then use ＋ Add books.

## Handy tips

- **Offline:** long-press a book (or tap ⬇ in the player) → **Save for offline**. Do this before flights or long drives.
- **Screen-off listening:** the app streams over a Google sign-in that lasts about an hour. It quietly keeps the next two chapters ready. For a single big `.m4b` file, use **Save for offline** before a long session. If playback ever stops, tap **Reconnect**.
- **Make audiobooks smaller:** to save Drive space, re-encode at speech quality (on a PC with ffmpeg). This keeps voice clear at about half the size:
  `ffmpeg -i input.m4b -ac 1 -c:a aac -b:a 48k output.m4b`
- **Quote posts:** select text → 📸 Post. Choose 4:5 post, square, or 9:16 story/reel. Download or Share straight to Instagram. Keep excerpts short and always credit the author.
- **Backup:** Settings → **Export progress & notes** gives you a JSON file. Highlights can be exported as Markdown from the Quotes tab.
- **Testing without Drive:** Settings → **Open folder** reads books straight from your laptop.

## Known limits (v1)

- Chapters stored inside a single `.m4b` file aren't listed yet. The whole file plays as one track, with seeking. Folders of mp3 files show full chapters.
- **Kindle and Audible purchases** are copy-protected (DRM), and removing that protection is against the law in India (Copyright Act, Section 65A) and most countries, so Pustak doesn't open those files. Instead, add them as **linked books** (＋ → Add a Kindle / Audible book). They sit in your library with a cover, progress, highlights and AI tools, and open in the Kindle or Audible app. Importing your Kindle `My Clippings.txt` adds those books automatically. For books you want inside Pustak itself, buy DRM-free copies where the store offers them, or use free public-domain books (Project Gutenberg, Standard Ebooks, LibriVox audiobooks).
- **Phone volume keys:** Android doesn't give them to web apps. The free, open-source **Key Mapper** app can turn them into page-turn keys while Pustak is open (step-by-step guide in the reader: ⋯ → Buttons, remotes & volume keys). Bluetooth page-turner remotes and keyboards work without any setup, and headphone, smartwatch and notification media buttons turn pages in **remote mode**.
- "Read along" opens the matching ebook while the audio keeps playing. Word-by-word highlighting in sync with the audio (like Audible's Immersion Reading) is a possible v2 feature.
