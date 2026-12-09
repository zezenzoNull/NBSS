# Pages release guide

The configured target is [Swar Studio on GitHub Pages](https://zezenzonull.github.io/NBSS/),
repository `zezenzoNull/NBSS`, URL base **`/NBSS/`**. Android and the optional AI
backend are deferred. Current validation and outstanding issues are in [TESTING.md](TESTING.md).

## Deploying

Pages source is already GitHub Actions. `.github/workflows/deploy-pages.yml` runs
on pushes to `main` or manual dispatch, installs with Node 24 and `npm ci`, runs
`npm run build:pages` with `BASE_PATH=/${repository-name}/`, adds `.nojekyll` and
`404.html`, uploads `dist/`, and uses `actions/deploy-pages` to publish it.
For this repository the base is `/NBSS/`, including its case and trailing slash.

`.github/workflows/ci.yml` separately runs typecheck, Vitest and the default build.
The deployment workflow itself does **not** run unit tests or depend on that CI job;
neither workflow currently runs these Edge E2Es. A successful Pages deployment is
not evidence that the E2Es passed. Require the checks in the release checklist before
merging; adding an automated E2E deployment gate is a lead/infrastructure decision.

To reproduce the artifact locally in PowerShell:

```powershell
$env:BASE_PATH = '/NBSS/'
npm.cmd run build:pages
node scripts/serve-pages.mjs --base /NBSS/ --port 4173
```

The static server intentionally adds no COOP/COEP and serves only under that path.
Use hash deep links (`/NBSS/#/audio/auto`), not server routes such as
`/NBSS/audio/auto`. Do not deploy the development server or a build generated with
the Android/local relative base `./`. After testing, remove `Env:BASE_PATH` if you
need a default relative build again. See [TESTING.md](TESTING.md) for the separate
production and opt-in live test commands.

## Caching and updates

Vite fingerprints generated JS/CSS/worker filenames. Workbox precaches app assets
matching JS/CSS/HTML/SVG/PNG, up to 6 MiB per file; it excludes `ffmpeg/**`.
The generated worker's scope is `/NBSS/`, with `index.html` as the navigation
fallback. A fresh online load must complete service-worker installation before
offline navigation works. Imported files and unsaved edits are **not** restored
from that shell cache. Browser storage policy/eviction can remove cached assets.

The large single-thread core is runtime cached on first successful request:
CacheFirst, cache `swar-ffmpeg-core-v1`, at most 6 entries, expiring after 30 days,
with purge-on-quota-error. A first visit does not download the core, so offline MP3,
FLAC, fallback decoding and FFmpeg video need an earlier online core use.
The JS and WASM are fetched from `/NBSS/ffmpeg/`, then loaded through blob URLs.

**Core upgrade caveat:** its public filenames and cache name are stable. Fingerprinted
app chunks do not invalidate that CacheFirst cache. If the core changes, the shell
owner must version its core URLs/cache coherently (both JS and WASM together) and
plan old-cache removal. `cleanupOutdatedCaches` handles obsolete precaches; it does
not by itself upgrade this separately named runtime core cache. A hard browser
refresh is not a reliable service-worker cache purge. “Clear local data” removes
OPFS/recent entries and deliberately retains offline app caches.

`VitePWA` uses `registerType: 'autoUpdate'`; the generated worker activates updates
automatically. `src/app/PwaUpdate.tsx` supplies `onNeedReload` and `onNeedRefresh`,
displaying a reload toast rather than automatically reloading the page when an
updated worker activates. Clicking Reload performs `window.location.reload()`.
This prevents a deliberate immediate document reload, not automatic persistence of
an in-flight media job. Save exports first. Task F checked initial installation and
offline reload; a two-version update with an active export still needs a manual check.

## Versioning and rollback

The package version is currently `0.0.0`; there is no user-visible release/build-ID
contract. Before a release, choose a semantic version and tag the reviewed commit
(for example `v0.1.0`); record its SHA, Node/npm versions, lockfile, core SHA-256,
test outputs and Pages deployment ID. A version bump alone does not invalidate the
stable FFmpeg cache. The lead owns package/workflow/cache changes, outside Task F.

For rollback, redeploy a known reviewed commit through the existing workflow.
Verify the resulting SW and artifact, including users returning with old caches.
Retain the matching GPL/MPL/LGPL source and notices for **every** binary release
you distributed, including rolled-back versions. Do not assume rollback removes a
bad core already held in a client runtime cache.

## Release checklist

- [ ] Review final integrated Studio status; publish only implemented claims in the feature matrix.
- [ ] Resolve the GPL core decision and ship full notices, exact corresponding source and rebuild/relink instructions. [Licensing audit](LICENSES.md) documents the current gap; root MIT alone is insufficient.
- [ ] Run `npx.cmd tsc -b`, `npx.cmd vitest run`, and the `/NBSS/` production build; archive actual results.
- [ ] Run audio E2E against the production bundle and Pages smoke under the static no-COOP/COEP server.
- [ ] Run opt-in `LIVE=1` checks against the actual deployed site from a network-enabled environment. Task F's network-denied attempts do not satisfy this item.
- [ ] Confirm all six hash routes survive reload, correct SW scope, offline home/auto restore, same-origin core URLs, MP3 export and a short mixed video merge.
- [ ] Perform the old-Hindi-song listening checklist and physical-device/background/storage tests in TESTING.md; verify 10–20 clips/20–30 minutes on target devices before promising that capacity.
- [ ] Verify first-install and two-version update behaviour with an active job; version the runtime core cache if the core changed.
- [ ] Record tag/SHA/version, deployed artifact and licence-source archive; verify no AI endpoint or native APK is advertised as available.

## Android — deferred

Capacitor dependencies, native-saving branches and an Android workflow exist as
infrastructure. Task F builds/tests the web artifact only. No APK, signing,
MediaStore/native Media3 exporter, Play Store release, or physical Android
verification is part of this release. The native video engine currently reports
unsupported. Resume Android as a separate approved workstream.

## Optional AI backend — deferred

The core app needs no backend and ships no model weights. Settings for a backend
URL/consent are not an implemented inference service. No server deployment or AI
model licence approval is included here.
