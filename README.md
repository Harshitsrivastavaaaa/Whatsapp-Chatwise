# WhatsApp Chatwise

**AI Automated Chats and Broadcasting.**

WhatsApp Chatwise is a WhatsApp assistant that runs on your own computer. It replies to customers automatically using keyword rules, an away message, and an offline AI that writes in English or Hinglish from your own product details. It also sends personalised broadcasts with images, and stops on its own if WhatsApp restricts or disconnects the number. All chats, contacts and AI models stay on your PC, with no cloud or paid API, and a live dashboard shows everything as it happens.

---

## ✨ What It Can Do

| Feature | What it does |
|---|---|
| Keyword rules | Instant replies when a message matches your rules, with names, greetings and menus |
| Away mode | An automatic reply when you're busy, or only during the hours you set |
| Offline AI replies | A local Ollama model writes replies in English or Hinglish, sent automatically or held as drafts |
| Product knowledge | The AI answers from your own products, prices and timings |
| Broadcast | Personalised bulk messages with an optional image, from a pasted list, CSV, TXT or PDF |
| Broadcast safety | Stops at once if WhatsApp restricts or disconnects the number, and continues later without repeats |
| Contacts | Reply to everyone, only to a whitelist, or to everyone except a blacklist |
| Dashboard | Live activity feed, daily stats, a 7 or 14 day chart, light and dark themes |

---

## 📋 Requirements

- **Windows PC** (tested on Windows 11). Other systems work if you run the commands yourself.
- **[Node.js](https://nodejs.org) 22.9 or newer** (tested on Node.js 24).
- **[Ollama](https://ollama.com)**, only if you want AI replies.
- **A phone with WhatsApp**, to link the account.
- **RAM:** 8 GB is enough for the small models. AI replies take 1 to 4 minutes on a low-end PC.

---

## ▶️ How to Start

The backend and frontend run together: one Node.js server runs the API and also serves the web pages. There is no separate frontend server to start.

### 1. Install (first time only)

1. Install **[Node.js](https://nodejs.org)** 22.9 or newer.
2. Install **[Ollama](https://ollama.com)**, if you want AI replies.
3. Open PowerShell in the project folder and run:

```powershell
npm install
```

### 2. Download an AI model (first time only)

Models are not included in the download from GitHub, because each one is gigabytes. They go in the `models/` folder at the top of the project.

Double-click **`models/download-models.bat`** and pick from the list, or run:

```powershell
npm run models -- gemma2:2b
```

`gemma2:2b` is the default the app expects, so start with that one. To see the full list and pick by number, run `npm run models` with no name.

| Model | Size | Notes |
|---|---|---|
| `gemma2:2b` | 1.6 GB | Default. Start with this |
| `qwen2.5:3b` | 1.9 GB | Larger. Try it if replies are weak |
| `qwen2.5:1.5b` | 1.0 GB | Small, for PCs short on memory |
| `gemma3:1b` | 0.8 GB | Smallest and quickest |
| `llama3.2:3b` | 2.0 GB | Alternative to try |
| `phi3:mini` | 2.2 GB | Weak at Hinglish in testing |

Any model from [ollama.com/library](https://ollama.com/library) works, for example `npm run models -- llama3.2:3b`. The downloader runs its own short-lived Ollama, so an Ollama you already have running is left alone. A stopped download resumes next time. More detail is in [`models/README.md`](models/README.md).

Skip this step if you only want keyword rules, away mode and broadcasts.

### 3. Start the backend and frontend

Either double-click **`start.bat`**, which starts the server and opens the tool in your browser, or run:

```powershell
npm start
```

When you see `WhatsApp Chatwise running at: http://localhost:3000`, it's ready.

| Page | Address |
|---|---|
| Home page | http://localhost:3000 |
| The tool | http://localhost:3000/app |

To stop it, press **Ctrl + C** in the window running the server, or close that window.

### 4. Link WhatsApp

1. In the tool, press **Scan QR to Link** at the top.
2. On your phone, open **WhatsApp → Settings → Linked Devices → Link a Device**.
3. Scan the QR code. The status changes to **Connected**.

Your login is saved in `storage/whatsapp-session/`, so you only scan once.

### 5. Start the local AI (Ollama)

**Automatic (recommended).** You don't need to start Ollama yourself. The first time the AI is needed, the app runs `ollama serve` in the background with the `models/` folder, and stops it when the app closes.

**Manual.** To run Ollama yourself, for example to see its output, start it before the app, in its own PowerShell window in the project folder:

```powershell
$env:OLLAMA_MODELS = "$PWD\models"
ollama serve
```

Then start the app as normal.

> If an Ollama is already running when the app starts, for example from the system tray, the app uses that one and its own models folder, not `models/`. Quit it first if your models don't show up.

**Check that it works.**

1. Open **AI Assistant** in the tool. **Local Model** lists the models it found.
2. Pick `gemma2:2b`, or whichever you downloaded.
3. In the test box below the settings, type a message a customer might send and press **Try**. The first reply can take a few minutes on a slow PC while the model loads.

To use models from another folder, copy `.env.example` to `.env`, set `STUDIO_MODELS_DIR`, and restart the app.

### 6. Set up and turn on the automation

Nothing is sent until you switch it on:

1. **Rules:** add keyword replies, or start from **Template Library**.
2. **Away Mode:** write your away message, and set hours if you want.
3. **Contacts:** choose who gets replies: everyone, a whitelist, or everyone except a blacklist.
4. **Broadcast → Product knowledge:** add your products, prices and timings, so the AI has real facts.
5. **AI Assistant:** set AI replies to **Draft**, and check a few drafts in the tool.
6. **Auto-Reply switch:** turn it on at the top of the tool. Replies now go out.
7. When the AI drafts look right, you can change AI replies to **Auto**.

To send a broadcast, open **Broadcast**, add recipients and a message, try **Dry Run / Test Mode** first, then start it. Read [Broadcast safety](#broadcast-safety) before messaging many people.

### Everyday use

| To | Do this |
|---|---|
| Start | Double-click `start.bat` |
| Stop | Press Ctrl + C in the server window, or close it |
| Change the AI model | **AI Assistant → Local Model** |
| Get another model | Double-click `models/download-models.bat` |
| Pause all auto-replies | Turn off the **Auto-Reply** switch |
| Back up your data | Copy the `storage/` folder |

---

## ⚙️ Settings

Copy `.env.example` to `.env` to change these. All are optional.

| Setting | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port for the tool |
| `HOST` | `127.0.0.1` | Only this computer can open the tool. `0.0.0.0` lets your whole network in, with no password |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Where Ollama runs |
| `STUDIO_MODELS_DIR` | `models` | Folder of AI models the app starts Ollama with |

---

## 🗂️ Project Structure

```text
backend/
  src/
    index.js        Starts the server and serves the frontend
    config/         Ports, folders and other settings
    lib/            Live dashboard events, safe JSON saving
    middleware/     Local-only guard, upload errors
    routes/         One file per API area
    services/
      ai/           Local Ollama models and drafts
      broadcast/    Campaigns and safety stops
      documents/    Reading PDFs
      knowledge/    Product knowledge search
      rules/        Keyword rules, away mode, contacts
      storage/      Uploaded files
      whatsapp/     Connection and incoming messages
  tests/
    services/       Same folders as src/services
    frontend/       Tests for shared frontend code
frontend/
  pages/            Home page (index.html) and tool page (app.html)
  assets/
    css/            app/ and home/ styles
    js/
      app/          Tool scripts, one folder per page:
                    core, overview, ai, rules, away, contacts,
                    broadcast, activity, settings, whatsapp
      home/         Home page script
      shared/       Used by both (country codes)
    icons/          Favicons and app icons
    vendor/         Third-party files (Lucide icons)
models/             Local AI models (never committed)
  download-models.bat  Double-click to download a model
scripts/            Model downloader, icon generator
storage/            Your data, created on first run and never committed
  data/             Settings, logs, drafts, knowledge, campaigns
  uploads/          Campaign image, knowledge files
  whatsapp-session/ Your WhatsApp login
```

To back up your data, copy the `storage/` folder. Models can always be downloaded again.

---

## 💬 Keyword Rules

- **Six ways to match:** contains, exact, starts with, ends with, contains all words, and regex.
- **Order matters:** rules are checked from top to bottom, and the first match wins. Use the arrows to reorder them.
- **Cooldown:** each rule can wait a number of minutes before answering the same contact again.
- **Templates:** ready-made rules for greetings, busy messages, location and a numbered menu.
- **Tags in replies:** `{name}`, `{first_name}`, `{phone}`, `{greeting}`, `{time}`, `{date}`, `{day}`, `{month}`, `{random_code}` and `{incoming_text}`.
- **Varied wording:** `{Hi|Hello|Hey}` picks one option at random.

## 🌙 Away Mode

Replies when no keyword rule matches. Turn on the schedule to send it only during set hours, for example `22:00` to `08:00`. Quick presets cover common cases.

## 👥 Contacts

- **Everyone:** reply to all direct messages.
- **Whitelist:** reply only to the contacts you list.
- **Blacklist:** reply to everyone except the contacts you list.

Groups are ignored while **Direct Chats Only** is on in **Settings → Delivery**.

## 🤖 AI Replies

The local model writes replies, and messages never leave your PC.

- **Off:** no AI replies.
- **Draft:** the AI writes a reply, and you send, edit or regenerate it.
- **Auto:** replies go out by themselves, in place of the away message.

Good to know:

- AI replies are written only for messages no keyword rule matches, and never for blacklisted contacts or chats you're active in.
- It remembers the recent conversation in each chat, and answers in Hinglish when the customer writes in Hinglish.
- Auto mode stops after 10 replies per chat per hour, in case two bots start talking to each other. Later replies wait as drafts.
- Small models can make things up. Use Draft mode until the answers look right.

## 🛍️ Product Knowledge

In **Broadcast**, open **Product knowledge** and add your products, or upload a TXT, CSV, Markdown or PDF price list.

- For each message, the app finds the matching entries and gives only those to the model, so small models stay quick.
- If nothing matches, the AI is told not to invent an answer.
- Keep entries short and specific, with exact prices and timings. One product or topic per entry works best.
- Uploaded files are kept in `storage/uploads/knowledge/`.
- Use **Ask it like a customer** to check answers. It shows which entries were used.

## 📢 Broadcast

- **Recipients:** paste a list such as `919876543210, Alex`, or upload a CSV, TXT or PDF.
- **Country code:** choose a country from the dropdown to add a code such as `+91` to numbers that have none.
- **Tags:** `{name}`, `{first_name}`, `{phone}`, `{time}`, `{date}`, `{random_code}`, `{custom1}` and `{custom2}`, plus `{Hi|Hello|Hey}` for varied wording.
- **Image:** add one JPG or PNG up to 5 MB, sent with the message as its caption (at most 1,024 characters). It stays selected after a restart, so remove it when you no longer want it sent.
- **Pacing:** a random gap between messages, a typing indicator, and a 25 second pause after every 20 messages.
- **Controls:** start, pause, resume and stop, with live progress.
- **Dry Run / Test Mode:** run a campaign without sending anything.
- **Export:** download the results as a CSV file.

### Importing from a PDF

Choose a PDF with real text, up to 10 MB. The tool finds names and phone numbers and puts them in the recipient box for you to check. Scanned PDFs are images and can't be read.

### Broadcast safety

Bulk messaging on a personal number can get it restricted or banned, and pacing does not prevent that.

- A campaign stops straight away if WhatsApp disconnects, removes the linked device, restricts the number, or after 3 failed sends in a row.
- A restriction from WhatsApp is shown on the Broadcast page, and sending is blocked until it ends.
- Who was sent to is saved, so a stopped campaign can continue in small batches without messaging anyone twice.
- Only message people who have agreed to hear from you. For marketing at scale, use the official WhatsApp Business Platform.

---

## 🔒 Safety & Privacy

- **Local only:** the tool has no password, so it only listens on `127.0.0.1`, and it blocks requests from other websites.
- **Pause when you chat:** when you type in a chat yourself, the bot stays quiet there for 30 minutes. Change it in **Settings → Delivery**.
- **Gap between replies:** an optional minimum gap between auto-replies to one contact, off by default.
- **Saved state:** cooldowns and pauses are kept in `storage/data/state.json`, so they survive restarts.
- **Git:** `storage/` and the model files in `models/` are ignored. Never commit `storage/`: it holds your WhatsApp login, private messages and uploads.

---

## 🧪 Tests and Scripts

| Command | What it does |
|---|---|
| `npm start` | Starts the backend and frontend |
| `npm run models` | Downloads AI models into `models/` |
| `npm test` | Runs the tests. They use a temporary folder and never touch `storage/` |
| `npm run icons` | Rebuilds the favicon and app icons from `scripts/make-icons.js` |

---

## 🛠️ Troubleshooting

| Problem | Fix |
|---|---|
| The app closes with `EADDRINUSE` | Port 3000 is taken, usually by another copy of the app. Close it, or set `PORT` in `.env` |
| No QR code | Press **Scan QR to Link** again, or restart the app |
| `Model "…" was not found` | Pick another model in **AI Assistant**, or download it with `models/download-models.bat` |
| AI shows a memory error | Close other apps, or pick a smaller model such as `qwen2.5:1.5b` |
| AI uses the wrong models folder | An Ollama was already running. Quit it, including from the system tray, and restart the app |
| Replies stop after a broadcast | WhatsApp may have restricted the number. Check the Broadcast page, and wait until it ends |

---

*Not affiliated with WhatsApp LLC or Meta Platforms, Inc.*
