# NeeruAI

by Ujjwal

A local audio restoration studio for old recordings and a video joiner for phone clips. Built with React 19, Vite 8, strict TypeScript, and Tailwind 4. Runs as a static website, installable PWA, or Capacitor Android app.

## Live site

[Open NeeruAI](https://zezenzonull.github.io/NBSS/) — repository `zezenzoNull/NBSS`, deployed under `/NBSS/` by `.github/workflows/deploy-pages.yml`. Deep links use hashes, for example [automatic restoration](https://zezenzonull.github.io/NBSS/#/audio/auto) and [video joiner](https://zezenzonull.github.io/NBSS/#/video). The deployed revision may differ from this worktree. Task F's live Edge checks were attempted but blocked by the execution environment's network policy; see [test results](docs/TESTING.md).

## Features

- Automatic local restoration: damage analysis, Gentle/Balanced/Strong presets, hiss/hum/click reduction, approximate declipping, tone/dynamics/loudness controls, mono preservation, loudness-matched A/B playback, and WAV/MP3/FLAC export. Listen before accepting repairs; synthetic bandwidth extension is optional and off by default.
- Video joining: reorder, trim and preview clips; choose size/quality, crop or letterbox, keep/remove audio, and export H.264/AAC MP4. WebCodecs is selected by runtime probes, with a slower, memory-limited single-thread FFmpeg fallback. Long phone projects still need physical-device endurance testing.
- PWA shell and offline DSP/WAV after a successful online load. MP3/FLAC and FFmpeg video need their initial core download online. Recent-project shortcuts do not preserve imported source media.
- Advanced Studio is **in progress**; this worktree still has a placeholder route. **Android APK and optional AI backend are deferred.** Android build notes elsewhere in this README are infrastructure references, not a released APK claim.

See the [platform feature matrix](docs/FEATURE_MATRIX.md), [testing guide](docs/TESTING.md), and [release checklist](docs/RELEASE.md). Original project code has an MIT grant; the deployed FFmpeg core is **GPL-2.0-or-later**, with unresolved release/source-distribution duties documented in [licences](docs/LICENSES.md).

## Browser support

Edge on Windows is the automated baseline. Chrome desktop uses the same browser APIs but has not been independently run in Task F. Chrome Android, Safari macOS/iOS, Firefox desktop/Android and installed PWAs need manual checks; API and codec support vary by browser, OS and hardware. A narrow mobile viewport is not a physical-phone test.

Direct file saving uses `showSaveFilePicker` when available; other browsers use downloads. Video can use OPFS temporary output or a memory fallback. WebCodecs requires codec probes, and the app's global AudioEncoder gate sends older Safari and Firefox Android to FFmpeg. GitHub Pages has no COOP/COEP requirement because the shipped core is single-threaded. Offline caches may be evicted; importing a file again is required after reload. See [feature-specific limits](docs/FEATURE_MATRIX.md).

## Tools

- **Audio Restoration:** automatic presets and an advanced studio for careful restoration of treasured recordings.
- **Video Joiner:** combine, arrange, trim, and compress clips into one file.
- **App shell:** dark/light themes, local defaults, recent-project shortcuts, file import, Help, and storage cleanup.

The shell and build infrastructure are implemented in Task A. Media processing pages and Android packaging are separate workstreams; their availability depends on which changes have been integrated. See [architecture and ownership](docs/ARCHITECTURE.md) and [research](docs/RESEARCH.md).

## Quick start

Use Node.js 24 and npm. No backend is needed for local processing.

```sh
npm install
npm run dev
```

On Windows PowerShell, use `npm.cmd` / `npx.cmd` if execution policy blocks the `.ps1` launchers. Development and production builds copy the installed single-thread FFmpeg core to `public/ffmpeg/`; these generated core files are not committed. No third-party CDN is needed at runtime.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Copy FFmpeg core, then start Vite |
| `npm run build` | Copy FFmpeg core, typecheck, and build `dist/` |
| `npm run build:pages` | Build using `BASE_PATH`, or derive it from `GITHUB_REPOSITORY` |
| `npm run preview` | Serve the production bundle locally |
| `npm run typecheck` | Run `tsc -b` |
| `npm test` | Run Vitest |
| `npm run test:e2e` | Run Playwright tests when that workstream is integrated |
| `npm run lint` | Run the existing Oxlint configuration |
| `npm run gen:icons` | Regenerate committed PNG icons from `public/logo.svg`, with no extra dependencies |
| `npm run cap:sync` | Build web assets and sync the Android project |
| `npm run android:debug` | Build a debug APK with the Windows Gradle wrapper |

App tests live in `tests/app/`. Recent-project CRUD uses a mocked lazy database boundary; it does not emulate IndexedDB. The sorting, limits, route validation, preferences, file handoff, and confirmation behavior are covered separately.

After a `/swar-studio/` production build, `node tests/app/verify-production.mjs` checks real browser IndexedDB/OPFS cleanup, theme and default persistence, service-worker scope, offline navigation, and sub-path asset URLs. It uses Playwright Chromium or an installed Chrome/Edge binary (`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can override), and writes screenshots to `test-results/app/`.

## GitHub Pages & PWA

In the repository, set **Settings → Pages → Source → GitHub Actions**. A push to `main` runs `.github/workflows/deploy-pages.yml`; manual dispatch also works. CI runs typecheck, tests, and the production build for every push and pull request.

The deployment uses `BASE_PATH=/<repository-name>/`, creates `.nojekyll` and `404.html`, uploads the Pages artifact, and deploys it. Routes use hashes (`#/audio/auto`, `#/audio/studio`, `#/video`), so refreshes and deep links work on static hosting. For a user/organization root Pages site, set the deployment workflow's `BASE_PATH` to `/`. The `build:pages` helper detects `owner.github.io` automatically when no explicit override is set. For custom paths, use an explicit `BASE_PATH`; the default local/Android base is `./`.

```sh
# POSIX shell
BASE_PATH=/swar-studio/ npm run build:pages
```

```powershell
$env:BASE_PATH = '/swar-studio/'
npm.cmd run build:pages
Remove-Item Env:BASE_PATH
```

The manifest is scoped relative to its deployment directory. App assets are precached; the large FFmpeg core is excluded and cached on first use for up to 30 days. Visit online once before using the app offline; FFmpeg-dependent features need their first core download online too. Installation is offered only when the browser supports it, or through its own install menu. Updates activate automatically and display a reload toast so users can save their work before refreshing.

## Android

The Android project is supplied by the Android packaging workstream. Local builds require **JDK 21**, the **Android SDK**, and the generated `android/` directory. Build with base `./`, then run `npm run cap:sync` and `npm run android:debug` on Windows. On Linux/macOS use `cd android && ./gradlew assembleDebug`. Additional native setup is planned in `docs/ANDROID.md`.

`.github/workflows/android-apk.yml` builds debug APKs on manual dispatch and tags matching `v*`. It fails early with a clear message if `android/gradlew` is missing. To also build a signed release, configure all four repository secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. The keystore is decoded into runner temporary storage, used through a temporary Gradle init script, then removed. APKs are uploaded as workflow artifacts; no store publishing occurs.

## Shell integration APIs

Other workstreams can import these modules without changes to shared UI:

- `src/app/settings.ts`: `useSettings()` returns `{ settings, updateSettings }`. Fields: `defaultRestorationPreset` (`gentle | balanced | strong`), `defaultVideoQuality` (`small | balanced | high`), `aiBackendUrl`, `aiConsent`. Defaults are balanced; consent is false. `updateSettings(partial)` is also exported for non-hook callers. A configured URL and consent do not themselves enable any network operation.
- `src/app/pendingFiles.ts`: consume `takePendingFiles('auto' | 'studio' | 'video')` when opening a tool. `setPendingFiles(kind, files)` stages files in memory for one use. Import chooses automatic audio restoration or video joining; mixed audio/video selections ask the user to select one kind. Nothing survives a page reload. In React StrictMode, consume files in a mount effect guarded with `useRef(false)`, then retain them in component state. Rendering, state initializers, and unguarded effects may run twice in development.
- `src/app/recentProjects.ts`: `addRecent({ id, kind, title, updatedAt, route })`, `listRecent(limit)`, `removeRecent(id)`, `clearRecent()`. Use Unix milliseconds for `updatedAt`. Routes must match their kind (`/audio/auto`, `/audio/studio`, `/video`, optionally followed by a query). Entries are shortcuts; the feature owns any persisted project content. Catch storage failures so processing remains available in private/limited-storage sessions.
- `src/app/theme.ts`: `useTheme()` returns `{ theme, setTheme, toggleTheme }`. The entrypoint initializes the document's `data-theme`. OS appearance is followed until an explicit choice is saved.

## Privacy & restoration ethics

Core processing is local. No media is uploaded unless the user explicitly consents to an optional AI backend and chooses an AI operation. The app shell stores settings only and makes no AI network calls. Preferences use localStorage; recent entries use IndexedDB; temporary media may use OPFS. “Clear local data” removes recent entries and app-private temporary files after confirmation, while keeping preferences, source files, downloads, and offline app assets.

Restoration preserves the character of a recording. Synthetic bandwidth extension is generated content, not recovered original information. Only process recordings you have rights to use.

## Licences

The in-app **Help → About & third-party licences** lists React (MIT), Mediabunny (MPL-2.0), ffmpeg.wasm (MIT), FFmpeg and bundled codecs (LGPL/GPL, build dependent), `@mediabunny/aac-encoder` (LGPL-2.1+), dnd-kit (MIT), Lucide (ISC), and Capacitor (MIT), with links to upstream notices. Review the exact FFmpeg core and corresponding-source obligations before redistributing releases. No AI model weights ship in this shell.
