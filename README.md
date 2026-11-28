# CleanSweep X

CleanSweep X is an interactive macOS system cleaner and storage optimization workspace built with React, TypeScript, Tailwind CSS, D3.js, and an Express backend supporting both Google Gemini AI and Hermes-Agent Server API connectivity.

## Features

- **Smart Scan & System Junk Analyzer**: Run an animated multi-stage scan across Developer & Xcode caches (`DerivedData`, CoreSimulator, Homebrew/npm), application caches, diagnostic logs, Mail attachments, and Trash bins, with unified disk accounting and one-click cleanup.
- **Space Lens & D3.js Disk Usage Chart**: Interactive D3.js donut and stacked proportional bar charts breaking down disk usage by file type (`Media`, `Applications`, `Documents`, `Caches & Dev`, `System`, and `Available`), paired with a multi-level folder drill-down map and breadcrumb navigation.
- **Large, Old & Duplicate File Finder**: Search and filter large installers, 4K videos, and archives by size and kind, or switch to **Duplicate Clusters** and use **Smart Select** to mark redundant copies while preserving the newest primary file.
- **App Uninstaller & Startup Manager**: Inspect application bundles alongside their leftover caches, support files, and preferences, or toggle heavy macOS Login Items and Launch Agents to reclaim startup RAM.
- **Privacy & Browser Cache Cleaner**: Clear GPU caches, tracking cookies, and browsing histories across Google Chrome, Safari, Arc Browser, and macOS System Privacy.
- **Smart AI Advisor (`gemini-4-hydrogen`)**: Server-side Gemini integration that explains unfamiliar macOS paths inline, audits startup agents, and generates actionable one-click cleanup plans directly against the live disk snapshot.
- **Hermes-Agent Server API Bridge**: Switch engines inside the AI Console to stream responses via Server-Sent Events (SSE) from an OpenAI-compatible Hermes-Agent gateway (`POST /v1/chat/completions`).

## Environment Variables

Configure these variables in your environment or **Settings > Secrets** (see `.env.example`):

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for Gemini AI) | Server-side API key for `@google/genai` (`gemini-4-hydrogen`). |
| `HERMES_API_URL` | Optional | Base URL of your Hermes-Agent gateway (for example, `http://127.0.0.1:8642` or your HTTPS tunnel URL). |
| `HERMES_API_KEY` | Optional | Bearer token (`API_SERVER_KEY`) for your Hermes-Agent gateway. |
| `APP_URL` | Runtime | Public URL where the application is hosted. |

## Connecting Hermes-Agent

1. Enable the API server in `~/.hermes/.env`:
   ```env
   API_SERVER_ENABLED=true
   API_SERVER_KEY=your-secure-api-key
   ```
2. Start the Hermes gateway:
   ```bash
   hermes gateway
   ```
3. Set `HERMES_API_URL` and `HERMES_API_KEY` in **Settings > Secrets**, then switch to **Hermes-Agent** inside the **AI Advisor** drawer and click **Probe** to verify connectivity.

## Local Development

```bash
npm install
npm run dev
```

The Express server starts on port `3000` with Vite middleware in development mode.

## Scripts

- `npm run dev` — Start the Express + Vite development server (`tsx server.ts`)
- `npm run build` — Build the production frontend bundle (`vite build`)
- `npm start` — Run the production server (`node server.ts`)
- `npm run lint` — Type-check the TypeScript codebase (`tsc --noEmit`)
