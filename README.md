# CleanSweep X

CleanSweep X is a macOS system cleaner and storage optimization workspace built with React, TypeScript, Tailwind CSS, D3.js, and an Express backend supporting native macOS execution, browser local folder scanning, Google Gemini AI, and Hermes-Agent Server API connectivity.

> **Preview vs. Local iMac Install**: When viewed in a cloud browser preview, CleanSweep X displays a clearly labeled **Preview Sample** dataset so you can explore every screen and chart immediately (and optionally connect your iMac via **Connect iMac**). When installed and run locally on your iMac (`npm run dev` or `npm start` on macOS), sample data is automatically bypassed and CleanSweep X reads and cleans your real iMac directly.

## Real Ways to Inspect & Clean Your iMac

1. **Run Locally on Your iMac (Native macOS Mode — Full Direct Cleaning)**
   - When you clone and run `npm run dev` directly on your iMac (`process.platform === "darwin"`), CleanSweep X automatically detects macOS, inspects your real hardware (`scutil`, `sysctl`, `sw_vers`, `df`), `~/Library/Caches`, `Xcode/DerivedData`, `~/.Trash`, `~/Downloads`, `/Applications`, and `~/Library/LaunchAgents`, and cleans selected paths directly.
2. **Browser Local Folder Scanner (Chrome / Edge / Safari)**
   - Click **Connect iMac → Choose Folder** to scan any real folder on your iMac (`Downloads`, `Movies`, `Documents`, `Projects`). Computes real byte sizes, D3.js breakdowns, and SHA-256 duplicate file clusters locally in the browser, and deletes selected files directly when write permission is granted.
3. **Read-Only iMac Terminal Snapshot + Exportable `.zsh` Cleanup Script**
   - From any hosted browser, copy the built-in read-only `osascript` / `zsh` inspection command to capture your actual iMac specs, disk usage, caches, apps, and LaunchAgents, paste the JSON into CleanSweep X, review items across all 5 modules, and export or copy the generated `cleansweep-imac.zsh` cleanup script.
4. **Hermes-Agent Live iMac Sync**
   - Connect your iMac's `hermes gateway` (`HERMES_API_URL` + `HERMES_API_KEY`) to sync real iMac disk stats via `/api/hermes/scan-mac` and stream cleanup or diagnostic tasks over `/v1/chat/completions`.

## Modules

- **Smart Scan & System Junk Analyzer**: Inspects real `DerivedData`, `~/Library/Caches`, and `~/.Trash` with inline Gemini AI safety explanations.
- **Space Lens & D3.js Disk Usage Chart**: Interactive D3.js donut and stacked proportional storage bar paired with multi-level folder drill-down.
- **Large, Old & Duplicate File Finder**: Filter large files and inspect SHA-256 duplicate clusters with one-click **Smart Select**.
- **App Uninstaller & Startup Manager**: Inspect `/Applications` sizes and `~/Library/LaunchAgents`.
- **Privacy & Browser Cache Cleaner**: Target detected Safari, Chrome, Arc, and Firefox cache directories.

## Environment Variables

Configure these in **Settings > Secrets** or `.env` (see `.env.example`):

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for Gemini AI) | Server-side API key for `@google/genai` (`gemini-4-hydrogen`). |
| `HERMES_API_URL` | Optional | Base URL of your Hermes-Agent gateway (`http://127.0.0.1:8642` or HTTPS tunnel). |
| `HERMES_API_KEY` | Optional | Bearer token (`API_SERVER_KEY`) for your Hermes-Agent gateway. |
| `APP_URL` | Runtime | Public URL where the application is hosted. |

## Scripts

- `npm run dev` — Start the Express + Vite server (`tsx server.ts`)
- `npm run build` — Build the production frontend bundle (`vite build`)
- `npm start` — Run the production server (`node server.ts`)
- `npm run lint` — Type-check the TypeScript codebase (`tsc --noEmit`)

## How to Update

If you are running CleanSweep X locally on your iMac and want to update to a newer version:

1. **Pull or download the latest changes** (your `.env` file stays untouched):
   ```bash
   git pull origin main
   ```
   *(If you downloaded the project as a ZIP instead of using Git, replace the project files while keeping your existing `.env` file.)*

2. **Install any updated dependencies**:
   ```bash
   npm install
   ```

3. **Verify TypeScript and rebuild the production bundle**:
   ```bash
   npm run lint && npm run build
   ```

4. **Restart the server**:
   ```bash
   npm run dev
   ```
   *(Or `npm start` for production mode.)*

5. **Refresh your iMac scan**:
   - In **Native macOS Mode**, the updated app automatically rescans your iMac on load.
   - If you use **Terminal Snapshot** or **Browser Local Folder**, click **Connect iMac** in the top bar to load a fresh snapshot after updating.

