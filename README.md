# TUF LMS Automation Bot

An automation tool that logs into [The University of Faisalabad](https://tufportal.com) LMS portal, walks through your enrolled courses, and downloads lecture materials (PDFs, slides, docs, labs) automatically — organized neatly into `section/week` folders. Comes with a desktop UI (Electron) so you don't have to touch the command line.

## ✨ Features

- **Automated login & navigation** — signs into the TUF portal and drives the course/lessons pages using Playwright.
- **Smart section & week detection** — discovers all sections in a course and groups lectures by week automatically, including lab-numbered files.
- **Duplicate-safe downloads** — keeps a persistent state file (`download-state.json`) so re-running the bot only fetches new lectures, never re-downloads what you already have.
- **Organized output** — saves files into `downloads/<subject>/section<N>/week-<N>/`.
- **Direct + iframe download support** — handles both direct file links and lectures embedded in an iframe with a download button.
- **Date-aware filtering** — skips lectures that are scheduled for a future date so you never download placeholder/empty content.
- **Error resilience** — logs server errors (e.g. HTTP 500) per section instead of crashing the whole run, and continues with the next lecture.
- **Semester scan mode** — check download status (missing / up-to-date / not-yet-available counts) across multiple courses without actually downloading anything.
- **Desktop UI** — a lightweight Electron app to configure, run, and monitor downloads with live progress, without needing the terminal.

## 🧱 Tech Stack

- [Playwright](https://playwright.dev/) (Chromium) — browser automation
- Node.js (ESM) 
- [Electron](https://www.electronjs.org/) — desktop UI
- `dotenv` — environment configuration
- `file-type` — file type detection for downloads

## 📁 Project Structure

```
tuf-lms-automation-bot/
├── lms-bot/
│   ├── config.js            # Reads .env and exposes runtime config
│   ├── selectors.js         # CSS/text selectors for the LMS portal (easy to tweak if the UI changes)
│   ├── utils.js             # Core Playwright helpers (login, navigation, download handling, etc.)
│   ├── downloader.js        # Main automation logic — runDownloader() & getCourseLectureStatus()
│   ├── download-state.json  # Tracks already-downloaded lecture keys (auto-managed)
│   └── downloads/           # Default output folder for downloaded files
├── ui/
│   ├── main.js               # Electron main process (IPC handlers, window bootstrap)
│   ├── preload.cjs / preload.js
│   ├── index.html
│   ├── renderer.js
│   └── styles.css
├── tests/
│   └── example.spec.js
├── playwright.config.js
├── package.json
└── .env.example
```

## 🚀 Getting Started

### 1. Clone & install

```bash
git clone https://github.com/abmdevx/tuf-lms-automation-bot.git
cd tuf-lms-automation-bot
npm install
npx playwright install chromium
```

### 2. Configure environment

Copy `.env.example` to `.env` and fill in your TUF portal credentials:

```bash
cp .env.example .env
```

```env
BASE_URL=https://tufportal.com/login
EMAIL=your-email@tuf.edu.pk
PASSWORD=your-password

# Optional overrides
DOWNLOAD_PATH=./lms-bot/downloads
STATE_PATH=./lms-bot/download-state.json
SECTION_FOLDER_PREFIX=section
```

### 3. Run the bot (CLI)

```bash
npm run bot
```

This launches a visible Chromium browser, logs in, navigates to the configured course (`COURSE_INDEX`, default `4`), and downloads any missing lectures.

### 4. Run the desktop UI

```bash
npm run ui
```

Opens the Electron app ("LMS Notes Fetcher") where you can:
- Check your `.env` status (missing credentials, current config)
- Browse the list of enrolled subjects/courses
- Run a scan across the semester to see what's missing vs. up to date
- Start a full download run with live progress events
- Open the downloads folder directly from the UI

## ⚙️ How It Works

1. **Login** — Playwright fills in the email/password fields and submits the login form.
2. **Course navigation** — jumps to the course at `COURSE_INDEX` and opens its "Lessons" tab.
3. **Section discovery** — detects pagination/tabs to figure out how many sections exist.
4. **Lecture discovery** — scrapes lecture links per section, deduplicates them by normalized identity (filename/title), and groups them by week (explicit week number, or inferred from lab numbers).
5. **Download** — for each pending lecture:
   - If it's a direct file link, downloads it directly.
   - Otherwise opens the lecture (in-page or popup), finds the download button inside an iframe, and triggers the download.
6. **File organization** — moves each downloaded file into `downloads/<subject>/section<N>/week-<N>/`, avoiding filename collisions.
7. **State tracking** — records a stable key per lecture (subject + section + normalized file identity + publish date) in `download-state.json` so future runs skip anything already downloaded.

## 🖱️ Available Scripts

| Command | Description |
|---|---|
| `npm run bot` | Run the downloader from the CLI |
| `npm run ui` | Launch the Electron desktop app |

## 🔧 Configuration Reference (`.env`)

| Variable | Default | Description |
|---|---|---|
| `BASE_URL` | `https://tufportal.com/login` | LMS login URL |
| `EMAIL` | — | Your portal email (required) |
| `PASSWORD` | — | Your portal password (required) |
| `DOWNLOAD_PATH` | `./lms-bot/downloads` | Root folder for downloaded files |
| `STATE_PATH` | `./lms-bot/download-state.json` | Path to the download-tracking state file |
| `SECTION_FOLDER_PREFIX` | `section` | Prefix used for section folder names |
| `COURSE_INDEX` | `4` | Index of the course to target (0-based, as listed on the portal) |

## ⚠️ Notes & Limitations

- Selectors in `lms-bot/selectors.js` are tied to the current TUF portal markup — if the portal's UI changes, selectors may need updating.
- This tool is intended for **personal, authorized use** to back up materials you already have legitimate access to as an enrolled student. Use responsibly and in line with your institution's terms of service.
- Credentials are only ever read from your local `.env` file and used to authenticate directly against the portal — nothing is sent anywhere else.

## 📄 License

MIT © Abdullah — see [LICENSE](./LICENSE) for details.