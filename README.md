<p align="center">
  <img src="src/renderer/assets/logo.svg" width="96" alt="Notefall logo" />
</p>

<h1 align="center">Notefall</h1>
<p align="center"><em>Lecture notes, delivered.</em></p>

Notefall signs in to your university LMS (built for [The University of Faisalabad](https://tufportal.com)), finds the lectures you are missing and files them into `subject/week-NN` folders. It ships with a desktop app so you never need the terminal.

## Features

- **Library view**: subjects grouped by semester, with search, filters and live status badges (new to fetch, up to date, not scanned).
- **Scan without downloading**: check one subject or a whole semester first.
- **Duplicate-safe**: every LMS file is tracked by its numeric file ID, so same-named files are never confused and nothing is downloaded twice.
- **Correct weeks**: files are filed by the table's "Week No" header across all table pages, as `week-01` ... `week-16`. Files from older runs are moved into place automatically.
- **Activity view**: live progress, counters, an event log and a one-click "Open folder".
- **Dark and light themes**, toast notifications, accessible controls.
- **Safer by design**: sandboxed renderer, strict CSP, no `innerHTML` for LMS data, folder-opening restricted to your downloads directory.

## Getting started

```bash
npm install
npx playwright install chromium
cp .env.example .env     # then fill in EMAIL and PASSWORD
npm start                # desktop app
npm run bot              # CLI only
npm test                 # unit tests for week/file planning
```

## Project structure

```
notefall/
├── lms-bot/                     # Automation engine (Playwright), UI-agnostic
│   ├── config.js  selectors.js  utils.js  downloader.js
├── src/
│   ├── main/                    # Electron main process
│   │   ├── index.js             # App lifecycle
│   │   ├── window.js            # BrowserWindow + hardening
│   │   ├── paths.js
│   │   ├── config/              # app-info, .env status
│   │   ├── ipc/                 # channels + handler registration
│   │   ├── services/            # download, subjects/scan, folder, job-state, ui-events
│   │   └── utils/
│   ├── preload/index.cjs        # contextBridge API (window.notefall)
│   └── renderer/
│       ├── index.html
│       ├── assets/              # logo.svg, icon.png, favicon.ico/svg
│       ├── styles/              # tokens, base, layout, components/, views/
│       └── js/
│           ├── main.js          # entry
│           ├── app.js           # composition root
│           ├── api/             # preload bridge access
│           ├── state/           # store + initial state
│           ├── actions/         # ui + subject actions
│           ├── events/          # backend event -> state mapping
│           ├── components/      # sidebar, topbar, cards, toast, ...
│           ├── views/           # library, activity, settings
│           └── utils/           # dom, icons, format, theme
└── tests/
```

## Configuration (`.env`)

| Variable | Default | Description |
|---|---|---|
| `BASE_URL` | `https://tufportal.com/login` | LMS login URL |
| `EMAIL` / `PASSWORD` | required | Portal credentials (stay local) |
| `DOWNLOAD_PATH` | `./lms-bot/downloads` | Where files are saved |
| `STATE_PATH` | `./lms-bot/download-state.json` | Download tracking file |
| `INCLUDE_FUTURE_LECTURES` | `false` | Also fetch lectures the LMS dates in the future |
| `COURSE_INDEX` | `4` | Default course for the CLI |

## Notes

- Selectors in `lms-bot/selectors.js` depend on the portal's markup and may need updating if it changes.
- For personal, authorized use on materials you already have access to.

## License

MIT, see [LICENSE](./LICENSE).
