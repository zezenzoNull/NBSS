# Advanced Restoration Studio

Studio is a non-destructive, local audio editor at `#/audio/studio`. It has original
XP-era chrome and toolbar artwork: beige window faces, beveled controls, blue title
bars, white paper, navy waveforms and black inverted selections. The modern app
header/footer are omitted on this route through a three-line AppLayout branch.
There are no vendor logos, names, copied bitmaps or added package dependencies.

## Implemented workflow

- File: open audio or a local `.swarproj` reference, create stereo silence, close,
  save, save a named project copy, export a project reference, properties, recent
  local projects, back to home. Drag/drop and the app's pending-file handoff work.
- Sample-based cut/copy/paste/replace/delete/crop and insert silence at the cursor.
  The internal clipboard is worker-generated PCM persisted locally, so a pasted
  asset survives closing and reopening its project. Paste converts rates with the
  existing sinc resampler and maps channels to the destination layout.
- Unlimited operation history within the session; Undo/Redo and clickable history.
  A new operation after Undo discards the redo branch. Audio is immutable through
  the replay path; undo changes the history cursor rather than inverting effects.
- Linear/log/S fades, gain, peak or LUFS normalization, five-band parametric EQ
  (low shelf, three peaks, high shelf), high-/low-pass filters, linked peak-envelope
  compressor with attack/release/makeup/soft knee, existing true-peak limiter.
- Noiseprint capture from an explicitly selected noise-only interval; custom-profile
  Wiener noise reduction with amount/sensitivity/smoothing, four smoothing modes,
  independent attack/release and residual-output audition. The timing pass smooths
  measured gains from the engine's Wiener output on the original STFT phase.
- AR click/crackle detection and interpolation, sensitivity, maximum gap width and
  a blended second crackle pass; cursor click-repair action; constrained LSAR clipped
  peak repair; detected-harmonic mains removal; DC removal; reverse.
- Channel swap, mono mix, balance, individual L/R gain, phase inversion, keep L/R.
  The Channel Converter always processes the whole file, avoiding partial changes
  to the channel layout.
- Linked-channel WSOLA, 50–200% length at preserved pitch; ±12-semitone pitch shift
  using WSOLA plus bandlimited resampling with the original sample count.
- Local Auto Restore operation and a Vinyl preset through the existing engine.
  The UI explicitly calls this local DSP; no AI service/model is connected.
- Every processing dialog supports temporary Preview and A/B bypass before OK.
  Preview of inserted silence is silent and does not add history. Help explains
  the actual DSP. Processing can be cancelled by terminating the worker, including
  during synchronous DSP; subsequent actions reload persisted source PCM.
- WAV PCM16/24/f32, MP3 CBR/V0–V2, FLAC16/24 export through existing I/O helpers,
  rate conversion, mono and selection-only options. Render and Save are separate
  actions to retain fresh user activation for native file pickers.
- Batch: multiple files, Automatic preset or the active project's effect chain,
  sequential processing, per-file real phase progress, cancel, WAV/MP3/FLAC.
  A directory picker is offered when present; otherwise files download sequentially.
  Structural edits (cuts/pastes/crops/silence) are omitted from batch chains. Effect
  ranges become whole-file ranges. A noiseprint from a different rate is rejected.

## Views and interaction

The waveform is Canvas 2D at device pixel ratio, with separate channel lanes,
adaptive `hh:mm:ss.mmm` ruler, percent or dB amplitude, exact sample-derived
selection fields, overview, horizontal pan, zoom ratio and selection inversion.
Preferences allow waveform and paper colours while preserving the classic frame.
The playhead is a separate positioned line; animation does not repaint the PCM.

View > Spectrogram adds a shared-time-axis spectral pane, FFT 1024/2048/4096/8192,
60–120 dB range, linear/log frequency ruler and original magma-like LUT. Dragging
selects a time/frequency rectangle. Attenuation uses soft edges. Repair interpolates
neighbouring magnitudes and predicts phase using phase-vocoder instantaneous
frequencies, including off-bin tones. Both operate with surrounding audio context.

Play All, Play Selection, Pause/resume, Stop, start/end, ±5 s seek and loop are wired
to the current rendered PCM. A Web Audio clock drives the playhead, LCD, live FFT,
peak/RMS meters, peak hold and resettable clip indicator. The analyser shows a worker
average of the selection when stopped and a live AnalyserNode FFT while playing.
Preview A/B switches restart at the same relative preview position.

| Input | Action |
| --- | --- |
| Click / drag | Cursor seek / select range |
| Shift+click | Extend selection |
| Double-click | Select all |
| Magnify tool drag / click | Zoom to range / zoom in |
| Wheel / Ctrl+wheel | Pan / zoom around pointer |
| Overview click / scrollbar | Pan visible range |
| Right-click | Edit context menu |
| Touch drag / pinch | Select / zoom |
| Two-finger movement / long press | Pan / context menu |
| Menu arrow keys / Escape | Navigate items / dismiss |

Desktop is the priority. At narrow widths the toolbars wrap, meters narrow, history
moves below the document, and coarse-pointer controls use at least 40px targets
(mini transport uses 40px height). The page can scroll vertically.

| Shortcut | Action |
| --- | --- |
| Ctrl+N / Ctrl+O / Ctrl+S | New / open / save |
| Ctrl+Z | Undo |
| Ctrl+Shift+Z / Ctrl+Y | Redo |
| Ctrl+X / Ctrl+C / Ctrl+V | Internal cut / copy / paste |
| Delete / Ctrl+T | Clear / crop |
| Ctrl+A | Select all |
| Space | Play selection/current position or stop |
| Home / End | Seek to beginning/end |
| Up / Down | Zoom in/out |
| Ctrl+L | Loop toggle |
| F1 | Help |

Global editor shortcuts yield to text/number fields and modal dialogs. Tab reaches
all numeric fields and menu buttons. Canvas editing has precise keyboard alternatives
through selection fields and shortcuts.

## Project format and persistence

`project.ts` exports `Project`, `EditOp`, `SourceRef`, creation/serialization/parsing
and history helpers. Version 1 is JSON with an ID, name, immutable source reference,
sample clock/channel metadata, operations, history cursor, selection, view and an
optional captured noiseprint. Coordinates are integer samples in the render
**before** that operation, with exclusive range ends. Paste operations carry a local
PCM asset reference. Noiseprint values are unnormalised windowed FFT powers, not dB.

The `swar-studio-v1` IndexedDB database stores project JSON and fallback PCM blobs.
OPFS is preferred for source/clipboard PCM, using `swar-studio-<uuid>/<channel>.f32`.
An OPFS failure falls back to IndexedDB. The raw bytes are planar float32 at the
declared rate; browser-supported platforms use little-endian float32 storage.
Projects autosave after committed operations and debounce selection/view changes.
Opening and saving call the app's `addRecent` with a project-specific Studio route.

**A `.swarproj` file does not embed audio.** It can reopen only where its source and
clipboard assets still exist in that browser's local storage. It is not a portable
audio backup. Missing assets produce a clear error; the original recording should
be backed up separately. Clearing site data removes local projects/audio. Save As
creates another project ID while sharing immutable local audio references. Local
assets are retained; there is no garbage-collection/delete-project UI yet.

## Worker and performance design

`studio.worker.ts` owns source PCM, operation replay, clipboard slicing, snapshots,
noiseprints, average spectra, peak pyramids and spectrogram raster tiles. It reuses
the existing decode/export workers and restoration modules; the batch automatic
path uses the existing `AudioWorkerClient`.

Snapshots are immutable PCM references after recently visited history cursors,
maximum three with a 128 MiB PCM budget. Prefix signatures invalidate branched
histories; replay starts at the nearest valid preceding snapshot. The source and
current render remain separate from this snapshot budget. History itself has no
operation-count limit. Exact history results match replay without caching.

Per-channel min/max pyramids cover ×2 through ×65536. The PCM is the shared bottom
level. Arbitrary viewport bins use aligned dyadic blocks, preserving unaligned edge
samples; canvas drawing is proportional to screen width. Overview data are bounded.
The spectral worker retains at most six viewport rasters, capped at 1024×180 pixels.
Each column samples a windowed STFT frame rather than storing a whole-song STFT.
This bounds display work but can miss transients when greatly zoomed out; zoom in
for spectral surgery. Average spectra sample up to 256 frames.

The editor still loads full PCM. The worker source/current render, pyramids, main
playback copy, Web Audio buffer and effect temporaries can consume several times
the recording size. Ten-minute stereo files can require hundreds of MiB to over a
GiB, depending on history/effect. The snapshot budget is not a whole-app memory cap.
No streaming whole-song renderer is claimed. The playhead uses requestAnimationFrame
and canvases avoid per-sample work during interaction; sustained 60fps on ten-minute
material/mobile hardware has not been benchmarked or guaranteed.

Cut/paste/delete in the UI enable a symmetric five-millisecond seam crossmix.
Opposite sides meet at their average, tapering back to the original samples at the
outer edges. It preserves exact file length, unlike an overlap paste. This is not
a separate Paste Special overlap/crossfade mode. Pure edit functions default to
unmodified sample content when `boundaryFade` is omitted.

## Verification

Commands run in this worktree, using Windows `.cmd` launchers:

```text
npx.cmd tsc -b
npx.cmd vitest run tests/studio tests/audio/studio-dsp.test.ts
npx.cmd vitest run
npx.cmd vite build
npx.cmd playwright test --config src/features/studio/playwright.config.ts --reporter=list --trace=on --retries=0
npx.cmd playwright test --config src/features/studio/playwright.config.ts --repeat-each=10 --reporter=list --retries=0
```

TypeScript and the production/PWA build passed. The targeted suite has 21 tests;
the full suite passed 103 tests in 21 files. Tests prove exact edit content/counts,
bit-identical undo/redo, cache/branch/budget equivalence, serialization, brute-force
peak equivalence, fade shapes, gain/peak/LUFS normalization, EQ coefficient and
actual PCM centre gain, channel/dynamics/DC/limiter output, 1 kHz WSOLA pitch and
duration, octave shift, spectral attenuation/isolation, burst repair, adjustable
noise timing and click repair. A jsdom shell render is included.

The three Edge scenarios passed before the repeated stability run: desktop
import/select/Cut/Undo/Normalize/noiseprint/reduction/save/reopen/export; narrow
layout/transport/dialog cancellation; clipboard/spectral preview/active-render
cancellation/recovery/batch output. The full desktop test independently parses the
downloaded WAV: 529,200 frames, 44,100 Hz, mono, PCM24, peak 0.701150894. It captures
`test-fixtures/generated/studio.png` at 1366×768. Visual inspection found the
classic layout convincing; overlapping lane/ruler labels were spaced apart.
Generated fixtures, screenshots, downloads and traces are gitignored.

The stability run passed **30/30 scenarios** (each of the three tests repeated ten
times, no retries) in 3.4 minutes. WAV length/rate/depth/peak checks remained identical
across all desktop repeats. The initial browser startup issue was an environment
configuration problem (nested config working directory); it was fixed in the owned
runner. An initial ambiguous Save locator was corrected using explicit menu labels.

The root Playwright config currently matches only `video.spec.ts`. The Studio
runner lives in an owned path, extends it, selects `studio.spec.ts`, sets the root
working directory and uses port 5184. The lead can add Studio to the shared root
test match when integrating. No shared test configuration was edited.

## Limits and acceptance still needed

- Single open document; no MDI cascade/tile, recording, markers, pencil drawing,
  external system clipboard or Paste Special mix mode. Such menu items are omitted.
- Panels can be shown/hidden; they are fixed docks, not draggable floating windows.
- Only the classic frame theme is supplied; paper/wave colours and scale are editable.
- WSOLA can smear transients and change formants when pitch shifting. Spectral repair
  is approximate and needs clean context. Long/boundary clipping is left alone.
- Strong denoising can sound watery. The clip-restoration and true-peak results have
  the same approximation/certification limits documented in `AUDIO_DSP.md`.
- A/B switching restarts at the same relative position; it does not loudness-match
  the pending effect or crossfade between preview sources.
- Batch directory-less downloads can require browser permission for multiple files.
  Batch spectral rectangles expand to whole-file time ranges, so omit them from a
  batch chain when that would be inappropriate.
- Cancelling a worker during initial storage writes can leave an unreferenced local
  asset. No local asset garbage collector is implemented.
- Android hardware, native saving, real touch/pinch hardware and human listening on
  legally usable old Hindi recordings remain unverified. Browser tests use synthetic
  fixtures and do not establish restoration quality on historic music.

No commit was attempted. Review/commit and shared Playwright integration remain
with the lead.
