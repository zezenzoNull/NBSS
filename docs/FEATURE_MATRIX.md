# Feature availability

Code audited in Task F on 2026-12-09. This describes this worktree, not an assurance that
every feature is in the currently deployed revision. See [actual runs](TESTING.md).
Android packaging and the optional AI backend are **deferred**.

✅ implemented and covered on the stated path; ⚠️ implemented with the stated limitation,
or explicitly in progress; ❌ unavailable/deferred; 🧪 needs a manual browser/device check.
The Chrome/Edge column shares code, but automated browser results are **Edge on Windows**
only. No Chrome, Safari, Firefox, physical Android, or installed-PWA certification is implied.
The PWA column means a web app installed from this site, not the Capacitor APK.

| Feature | Chrome/Edge desktop | Chrome Android | Safari macOS/iOS | Firefox desktop/Android | Installed PWA | Android APK | Optional AI backend |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Import WAV/MP3/FLAC/M4A/AAC/OGG; browser decoder + FFmpeg fallback | ⚠️ codec-dependent; WAV exercised | 🧪 codecs/memory | 🧪 codecs/memory | 🧪 codecs/memory | 🧪 host browser codecs | ❌ deferred | ❌ deferred |
| Native sample-rate preservation | ✅ WAV; header-aware decoder | 🧪 device | 🧪 browser fallback may resample | 🧪 browser fallback may resample | 🧪 host browser | ❌ deferred | ❌ deferred |
| Damage analysis: hiss/hum/clicks, clipping, DC, balance, level, bandwidth, mono, silence | ✅ worker DSP; synthetic tests | 🧪 speed/memory | 🧪 speed/memory | 🧪 speed/memory | 🧪 host browser | ❌ deferred | ❌ deferred |
| Gentle/Balanced/Strong, intensity, automatic reprocessing, module toggles | ✅ worker DSP | 🧪 device | 🧪 device | 🧪 device | 🧪 device | ❌ deferred | ❌ deferred |
| DC-offset removal | ✅ 5 Hz high-pass | 🧪 device | 🧪 device | 🧪 device | 🧪 device | ❌ deferred | ❌ deferred |
| 50/60 Hz hum and detected harmonic notches | ✅ selective notches | 🧪 device | 🧪 device | 🧪 device | 🧪 device | ❌ deferred | ❌ deferred |
| Isolated click/crackle interpolation | ⚠️ AR repair; not dense surface-noise reconstruction | 🧪 device/listening | 🧪 device/listening | 🧪 device/listening | 🧪 listening | ❌ deferred | ❌ deferred |
| Declipping | ⚠️ approximate; long/boundary runs may remain | 🧪 device/listening | 🧪 device/listening | 🧪 device/listening | 🧪 listening | ❌ deferred | ❌ deferred |
| Hiss reduction | ⚠️ spectral estimate can include quiet music; listen for artefacts | 🧪 device/listening | 🧪 device/listening | 🧪 device/listening | 🧪 listening | ❌ deferred | ❌ deferred |
| Gentle EQ, dynamics, LUFS target and −1 dBTP safety limiter | ✅ DSP tests; targets may be limited by headroom | 🧪 listening | 🧪 listening | 🧪 listening | 🧪 listening | ❌ deferred | ❌ deferred |
| Mono preservation/channel balance | ✅ automatic DSP | 🧪 device | 🧪 device | 🧪 device | 🧪 device | ❌ deferred | ❌ deferred |
| Optional silence trim | ⚠️ off by default; changes duration | 🧪 device | 🧪 device | 🧪 device | 🧪 device | ❌ deferred | ❌ deferred |
| Synthetic bandwidth extension | ⚠️ off by default; generated detail, not recovered information | 🧪 listening | 🧪 listening | 🧪 listening | 🧪 listening | ❌ deferred | ❌ deferred |
| A/B playback, loudness matching, seek/loop, waveform and spectrum | ✅ controls implemented; listening still required | 🧪 audio activation/background | 🧪 audio activation/background | 🧪 audio activation/background | 🧪 background behaviour | ❌ deferred | ❌ deferred |
| WAV 16-bit dithered / 24-bit / 32-bit float; mono/rate selection | ✅ local worker encoding | 🧪 saving/memory | 🧪 saving/memory | 🧪 saving/memory | 🧪 saving/memory | ❌ deferred | ❌ deferred |
| MP3 CBR 128–320 / VBR V0–V2, FLAC 16/24 | ⚠️ first FFmpeg download required; GPL core | 🧪 WASM/memory | 🧪 WASM/memory | 🧪 WASM/memory | 🧪 first online core use | ❌ deferred | ❌ deferred |
| Studio exact editing, history, modeless noiseprint/EQ/dynamics, spectrogram | Implemented; browser/PCM regressions | 412x915 emulation; hardware unverified | Manual check required | Manual check required | Host browser; install unverified | Deferred | Local DSP |
| Video multi-file import, metadata/thumbnails, corrupt-clip exclusion | ✅ implemented; codec-dependent | 🧪 phone codecs/rotation | 🧪 HEVC/rotation | 🧪 codecs | 🧪 host codecs | ❌ deferred | ❌ deferred |
| Reorder by drag/touch/keyboard or up/down; remove; trim; sequential preview | ✅ implemented; video suite covers button order/trim | 🧪 real touch/rotation | 🧪 real touch | 🧪 device | 🧪 device | ❌ deferred | ❌ deferred |
| Small/Balanced/High/custom, resolution/bitrate/fps, contain/crop | ✅ implemented | 🧪 codec probe/device | 🧪 codec probe/device | 🧪 codec probe/device | 🧪 host codecs | ❌ deferred | ❌ deferred |
| H.264/AAC MP4, mixed dimensions/rates, silent clips; optional remove audio | ✅ implemented; short merge E2E | 🧪 codec probe/device | 🧪 codec probe/device | 🧪 codec probe/device | 🧪 host codecs | ❌ deferred | ❌ deferred |
| WebCodecs worker pipeline with streamed input/output | ⚠️ requires API + H.264 runtime probe | 🧪 device encoders | ⚠️ older Safari fails global AudioEncoder gate | ⚠️ desktop codec probe; Android global API gate fails | 🧪 host codec/storage | ❌ deferred | ❌ deferred |
| WASM AAC encoder fallback | ⚠️ used when worker AAC probe fails | 🧪 device | ⚠️ global AudioEncoder gate can bypass it | ⚠️ desktop only if global gate passes | 🧪 host API gate | ❌ deferred | ❌ deferred |
| Single-thread FFmpeg video fallback (no COOP/COEP) | ⚠️ slower; output held in WASM then copied | 🧪 high memory risk | 🧪 high memory risk | 🧪 high memory risk | 🧪 high memory risk | ❌ deferred | ❌ deferred |
| 10–20 clips / 20–30 minute projects | ⚠️ implemented pipeline, **not a measured long-project guarantee** | 🧪 physical endurance/RAM/heat | 🧪 physical endurance/RAM | 🧪 physical endurance/RAM | 🧪 foreground/background | ❌ deferred | ❌ deferred |
| Progress, cancel, retry, temporary-file cleanup | ✅ implemented; existing unit/video tests | 🧪 interruptions | 🧪 interruptions | 🧪 interruptions | 🧪 interruptions | ❌ deferred | ❌ deferred |
| Save directly through File System Access | ⚠️ HTTPS + activation; user picker | 🧪 browser/version-dependent | ❌ use download fallback | ❌ use download fallback | 🧪 host browser picker | ❌ deferred | ❌ deferred |
| OPFS video temp output, download fallback and preview | ⚠️ quota/access-dependent; buffer fallback warns | 🧪 quota/download | 🧪 quota/download | 🧪 quota/download | 🧪 quota/download | ❌ deferred | ❌ deferred |
| Native Documents/share and Media3 exporter | ❌ web uses picker/download; Media3 unavailable | ❌ no native bridge in browser | ❌ no native bridge | ❌ no native bridge | ❌ web PWA is not APK | ❌ deferred | ❌ deferred |
| Hash routes under /NBSS/, service worker and offline app shell | ⚠️ production smoke in TESTING.md | 🧪 install/cache eviction | 🧪 install/cache eviction | 🧪 cache eviction | 🧪 actual installation | ❌ deferred | ❌ deferred |
| Offline DSP/WAV; MP3/FLAC/FFmpeg video after core cached | ⚠️ first successful online app load; FFmpeg first use online too | 🧪 storage eviction | 🧪 storage eviction | 🧪 storage eviction | 🧪 storage eviction | ❌ deferred | ❌ deferred |
| Local preferences/recent shortcuts and clear local data | ⚠️ recent entries do not restore source media; OPFS cleanup | 🧪 private/storage mode | 🧪 private/storage mode | 🧪 private/storage mode | 🧪 storage mode | ❌ deferred | ❌ deferred |
| AI music restoration / stem separation | ❌ not implemented | ❌ not implemented | ❌ not implemented | ❌ not implemented | ❌ not implemented | ❌ deferred | ❌ deferred |

Evidence: `src/features/audio/{dsp,io,ui}`, `src/pages/AutoRestorePage.tsx`,
`src/pages/StudioPage.tsx`, `src/features/video/{engine,storage.ts,ui}`,
`src/lib/{platform,saveFile,ffmpeg}.ts`, `src/app/storage.ts`, `src/app/PwaUpdate.tsx`, and `vite.config.ts`.

Browser facts come from [RESEARCH.md](RESEARCH.md#video), especially its MDN references:
[WebCodecs codec selection](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection),
[VideoEncoder compatibility](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder),
[AudioEncoder compatibility](https://developer.mozilla.org/en-US/docs/Web/API/AudioEncoder), and
[showSaveFilePicker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker).
API availability does not guarantee H.264/AAC support. `supportsWebCodecs()` requires all four
global encoder/decoder constructors before the worker's AAC fallback is reachable; this is more
restrictive than Mediabunny's own extension capabilities. These platform cells are code-based
limitations and manual-check requirements, not browser test results.

## NeeruAI Studio update (Task H, 2026-12-10)

Restoration Pro adds auto mains removal, profile-free DeHiss, independent click/crackle
strengths, clipped-peak repair, document-to-playhead LUFS/true peak, LUFS normalization,
statistics, clipping/glitch search, auto trim, markers/regions and WAV extraction,
short repair and mono/stereo conversion. Render As exposes optional 16-bit TPDF
dither and resampling without limiting. Worker DSP is covered by generated-WAV
tests; the meter is not certified and repair is approximate. Full PCM is loaded.

Studio editing now supports 1–32 channels (Task I below). 32-channel recording remains deferred. ARA and VST/native
plug-in hosting are unavailable. Settings clearing preserves projects/PCM; Delete
project collects unreferenced assets. Legacy storage/cache names and /NBSS/ stay.
See [STUDIO.md](STUDIO.md). Desktop Edge and Android emulation do not establish
hardware Android, Safari or Firefox support.

## Multichannel Studio update (Task I, 2026-12-10)

| Capability | Implemented scope | Verification / limits |
| --- | --- | --- |
| Import/edit WAV and supported decoder formats | Studio 1–32 channels; Auto Restore remains 1–2 with a Studio suggestion | 6/32-channel generated WAV worker tests; six-channel FLAC browser import |
| Waveforms and enabled channels | Numbered scrollable lanes, dimmed exclusions, all-channel overview; saved per-effect masks | Excluded Normalize channel remains sample-exact after export; history and project reload covered |
| Monitor and Play Meters | Worker odd/even stereo mix; up to 32 original-channel meters | Bounded mix unit tests; 32-channel Edge playback; no speaker-layout interpretation |
| Channel Converter | Extract, stereo/mono mix, separate WAV saves for multichannel documents | DSP and browser tests; prior mono/stereo converter retained |
| Merge/append mono sources | Multiple-file Open or Insert > Audio Channel; new project, file order, silence padding | Equal rates required; combined maximum 32; imported sources remain local |
| Export and batch | WAV up to 32, FLAC up to 8, MP3 explicit stereo/mono mix | FLAC cannot hold 9–32 channels; batch multichannel layout converters skipped |
| Memory preflight | Warn above 1.5 GiB estimated PCM; bounded WAV header reads | Full PCM still resident; unknown-codec metadata may be unavailable; large-file/device endurance unverified |

Mono/stereo unit and browser regressions are retained. Hardware Android, Safari,
Firefox and installed-PWA multichannel behavior remain unverified. Recording,
ARA and native plug-in hosting remain deferred. See [STUDIO.md](STUDIO.md).
