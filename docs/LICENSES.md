# Licences and distribution obligations

Audited 2026-12-09 against `package.json`, installed package manifests/licence files,
`package-lock.json`, and the actual `@ffmpeg/core` WASM binary. Versions below are
installed versions, not the semver ranges in `package.json`.

## Project code and the GPL release decision

The root [LICENSE](../LICENSE) grants MIT rights to **NeeruAI (by Ujjwal) contributors' own
code**. It does not grant rights to third-party binaries or make the deployed bundle
MIT-only. Gregory Burlet's adapted repair code retains its separate MIT notice.

**Confirmed: the deployed FFmpeg core is GPL-2.0-or-later, not merely LGPL.**
`scripts/copy-ffmpeg-core.mjs` copies `@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.{js,wasm}`
into `public/ffmpeg/`, which Vite copies into the Pages artifact. The fact that the npm
package is a devDependency does not remove distribution obligations.

The binary's embedded configure string contains `--enable-gpl`, `--enable-libx264`
and `--enable-libx265`. Both encoders bring GPL obligations. The installed package's
`license` field independently says `GPL-2.0-or-later`. This matches the
[upstream build](https://github.com/ffmpegwasm/ffmpeg.wasm/blob/v0.12.10/Dockerfile)
and [FFmpeg's explanation of GPL-enabled builds](https://ffmpeg.org/legal.html).
Restricting UI use to MP3/FLAC does not remove GPL components already in that binary.

The core and its corresponding source must be distributed in a GPL-compliant way.
Whether this worker-based JS/WASM integration forms a single combined work is a
licensing assessment, not settled merely by using a separate Worker. If it is a
combined work, the distributed combination needs GPL-compatible terms and complete
corresponding source; the MIT permission on original files can remain, but cannot
override the GPL conditions on the combination. See
[GPL v2 sections 2–3](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html).

**Proposed lead decision:** keep the original-source MIT grant and distribute the
combined release on GPL-2.0-or-later-compatible terms, with the full corresponding
source/build materials and third-party notices. Alternatively commission and verify
a genuinely LGPL-only core without x264/x265/GPL components, then reassess the video
fallback (its current H.264 export uses x264). No app-wide relicensing has been silently
performed in Task F. Do not describe this release simply as “MIT licensed”.

## Direct runtime dependencies

MIT duty: retain the exact copyright and permission/warranty notice in copies or
substantial portions. ISC duty: retain the copyright and permission/warranty notice
in copies. “Keep notice” below means the full upstream text, not just this table.

| Package | Installed | Licence in installed manifest | Attribution / duty |
| --- | --- | --- | --- |
| `@capacitor/core` | 9.1.1 | MIT | Drifty Co., 2017–present; keep notice |
| `@capacitor/filesystem` | 9.0.0 | MIT | Ionic, 2025; keep notice; native branch is deferred |
| `@capacitor/share` | 9.0.2 | MIT | Ionic, 2020–present; keep notice; native branch is deferred |
| `@capacitor/splash-screen` | 9.0.2 | MIT | Ionic, 2020–present; keep notice; declared dependency, no active web splash integration found |
| `@dnd-kit/core` | 6.3.1 | MIT | Claudéric Demers, 2021; keep notice |
| `@dnd-kit/sortable` | 10.0.0 | MIT | Claudéric Demers, 2021; keep notice |
| `@dnd-kit/utilities` | 3.2.2 | MIT | Claudéric Demers, 2021; keep notice |
| `@ffmpeg/ffmpeg` | 0.12.15 | MIT | ffmpeg.wasm contributors; keep upstream MIT notice; wrapper licence does not cover the core |
| `@ffmpeg/util` | 0.12.2 | MIT | ffmpeg.wasm contributors; keep upstream MIT notice |
| `@mediabunny/aac-encoder` | 1.66.5 | **MPL-2.0 wrapper + LGPL-2.1-or-later embedded FFmpeg** | Vanilagy/Mediabunny and FFmpeg contributors; preserve both sets of notices and source/rebuild rights below |
| `idb` | 8.0.4 | ISC | Jake Archibald, 2016; keep notice |
| `lucide-react` | 1.89.0 | ISC | Lucide Icons and Contributors, 2026; keep notice **and Feather-derived icons' MIT notice**, Cole Bemis, 2013–present |
| `mediabunny` | 1.66.5 | MPL-2.0 | Vanilagy/Mediabunny contributors; preserve notices and make covered source available |
| `react` | 19.3.1 | MIT | Meta Platforms, Inc. and affiliates; keep notice |
| `react-dom` | 19.3.1 | MIT | Meta Platforms, Inc. and affiliates; keep notice |
| `react-router-dom` | 7.18.7 | MIT | React Training LLC (2015–2019), Remix Software Inc. (2020–2021), Shopify Inc. (2022–2023); keep full installed notice |

Primary upstream sources: [Capacitor](https://github.com/ionic-team/capacitor),
[Capacitor Filesystem](https://github.com/ionic-team/capacitor-filesystem),
[Capacitor plugins](https://github.com/ionic-team/capacitor-plugins),
[dnd-kit](https://github.com/clauderic/dnd-kit),
[ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm),
[Mediabunny](https://github.com/Vanilagy/mediabunny), [idb](https://github.com/jakearchibald/idb),
[Lucide licence](https://github.com/lucide-icons/lucide/blob/main/LICENSE),
[React](https://github.com/facebook/react), and [React Router](https://github.com/remix-run/react-router).
Use exact installed notices when assembling an artifact; upstream main branches can change.

## MPL and the AAC encoder's LGPL component

Mediabunny and the AAC extension's JS/TS wrapper use
[MPL-2.0](https://www.mozilla.org/en-US/MPL/2.0/). Distributing executable form requires
making the covered source, including changes to covered files, available under MPL
and telling recipients how to obtain it. Separate original app files do not all
become MPL merely because they import it; preserve covered-file notices.

The installed AAC extension README's **Provenance** section identifies unmodified
FFmpeg commit `60a2818f76dcd1fee3155b1791304af104a0fc1b` and Emscripten 4.0.21.
Its bundled AAC WASM enables no GPL, version-3, or nonfree components and is
LGPL-2.1-or-later. Its FFmpeg licence texts are in
`node_modules/@mediabunny/aac-encoder/licenses/ffmpeg/`; the package's root `LICENSE`
is MPL. See the [upstream AAC README](https://github.com/Vanilagy/mediabunny/blob/main/packages/aac-encoder/README.md).
Calling the entire package “LGPL” loses the MPL wrapper requirement.

Preserve LGPL notices/licence, identify the FFmpeg use, provide the exact FFmpeg
source and any modifications/build scripts, and provide a practical way to rebuild
and replace/relink the embedded library. This package inlines WASM in its worker JS;
a link to FFmpeg main alone is not a replacement/relinking plan. Preserve the wrapper
and bridge sources plus rebuild instructions and review compliance with
[LGPL v2.1 sections 4 and 6](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html).

## Exact shipped FFmpeg core

WASM SHA-256 (installed ESM binary copied to Pages):
`9f57947a5bd530d8f00c5b3f2cb2a3492faa7e5d823315342d6a8656d0a6b7b7`.

The embedded configuration enables these external libraries (not just example codecs):

| Configure flag/library | Licence family / release duty |
| --- | --- |
| `libx264` | GPL-2.0-or-later; GPL-enabled combined FFmpeg, source/notices |
| `libx265` | GPL-2.0-or-later; source/notices (no commercial licence acquired here) |
| `libvpx` | BSD-style; preserve notices and applicable patent grant |
| `libmp3lame` | LGPL; preserve notices and corresponding source/relinking rights |
| `libtheora`, `libvorbis` (libogg dependency) | BSD-style; retain notices |
| `libopus` | BSD-style; retain notices and patent terms |
| `zlib` | zlib; retain notice, mark changes, do not misrepresent authorship |
| `libwebp` | BSD-style; retain notices and patent terms |
| `libfreetype` | FreeType licence or GPL; preserve chosen licence and attribution |
| `libfribidi` | LGPL; preserve notices/source obligations |
| `libass` | ISC; retain notice |
| `libzimg` | WTFPL; retain provenance/licence in the source bundle |

The upstream Dockerfile also builds **HarfBuzz** for libass (MIT-style notice).
The enabled list above was extracted from the shipped WASM, not inferred from a
native ffmpeg installation. The pinned Dockerfile identifies upstream branches/tags,
but some references (for example LAME `master` and x264 `4-cores`) are mutable. A
reproducible complete-source archive needs their exact resolved revisions, patches,
Emscripten/toolchain and build scripts. That archive has **not** been assembled here.
FFmpeg copyright is held by the FFmpeg developers; external libraries keep their own
copyrights. Codec patents are separate from copyright licences.

## Declick adaptation

`src/features/audio/dsp/declick.ts` adapts AR residual detection/LSAR interpolation
from [gburlet/audio-restore](https://github.com/gburlet/audio-restore).
MIT, Copyright (c) 2022 Gregory Burlet. Retain the full notice already in
`src/features/audio/LICENSE-audio-restore.txt`, also displayed by the automatic audio
page. [Original licence](https://github.com/gburlet/audio-restore/blob/master/LICENSE.md).
The algorithm's academic provenance does not replace this code notice.

## Transitive and generated runtime code

The lockfile's non-dev graph additionally includes the following. Inclusion in that
graph is a conservative inventory, not proof every module survives tree-shaking.

| Packages | Installed version(s) | Licence / duty |
| --- | --- | --- |
| `@capacitor/synapse` | 1.0.4 | ISC; retain notice |
| `@dnd-kit/accessibility` | 3.1.1 | MIT; retain notice |
| `react-router` | 7.18.7 | MIT; retain notice |
| `scheduler` | 0.28.0 | MIT; retain Meta notice |
| `cookie`, `set-cookie-parser` | 1.1.1, 2.7.3 | MIT; retain each installed notice |
| `tslib` | 2.9.1 | 0BSD; no attribution condition, retain provenance in inventory |
| `@ffmpeg/types`, `@types/dom-mediacapture-transform`, `@types/dom-webcodecs`, `@types/react`, `csstype` | 0.12.4, 0.1.12, 0.1.13, 19.3.3, 3.2.4 | MIT; types only, not executable browser payload |
| Workbox window/core/precaching/routing/strategies/expiration/cacheable-response | 7.4.1 | MIT; Google LLC notice; generated SW/runtime is shipped despite build-time dependency placement |

## Release gap and required artifact contents

This document is an audit, **not evidence of completed licence compliance**. The Pages
workflow currently uploads `dist/` only. Repository docs and the root LICENSE are not
automatically included in it. Help has upstream links, but no complete corresponding
source package was found. The installed `@ffmpeg/core` tarball has only its manifest
and dist files, so npm package contents alone are insufficient.

Before the next distributable release, the lead must settle the GPL decision above,
ship complete third-party notices/licence texts alongside the artifact, provide
accessible version-matched covered source (including FFmpeg's exact external sources
and build tools/scripts), and publish explicit source/rebuild directions from the
site. Archive notices and source with the release, rather than relying on moving
upstream links. No AI weights or backend are included in this release scope.
