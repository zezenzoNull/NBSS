# NeeruAI Advanced Restoration Studio

The route #/audio/studio keeps the original XP-era frame, beige faces, blue
captions, white paper, navy waveforms and inverted selections. The original icons
are drawn for this app. Its title is NeeruAI - [file], with by Ujjwal at the right.
Help > About shows package.json's version and open-source credits. No dependencies
were added. The normal app header/footer remain omitted on this route.

## Editing and transport

Structural edits use integer sample positions and exclusive range ends. Cut,
Delete, Paste and Silence never crossmix seams, including old boundaryFade flags.
Silence inserts true zeros; Cut then Paste restores PCM exactly, even for 20-sample
stereo clips. Conversion still applies when pasting between rates/channel layouts.
Selection fields show hh:mm:ss.sss, accept clock times or seconds, commit on Enter
or blur and validate ranges. Escape restores a field. Shift+click anchors at the
farther edge. Shift+Home/End extends. Undo/Redo restore pre/post edit selections.
Empty files after Select All + Delete accept Silence and Paste.

Play All has a distinct glyph. Stop returns to playback's starting position.
Pause toggles resume, displays Paused and keeps the playhead visible. Resume
preserves loop bounds. Loop toggling preserves Play All/cursor ranges; selection
playback may follow its selection. Seeking past a playing selection continues to
the file end. Mono files show one Mono meter. Time, playhead, spectrum and meters
share the Web Audio clock.

## Menus, windows and shortcuts

Order: File Edit View Insert Special Process Effects Tools Options Window Help.
Real submenus group EQ, Filter, Fade, Dynamics, Pitch, Repair and Toolbars.
Process > Fade > In/Out runs instantly; Graphic opens an adjustable fade. Volume
opens gain. The data window has a working Close button and proportional XP-style
scrollbar: arrows, page clicks, thumb dragging, keyboard. Window lists the file;
Cascade/Tile rearrange the single document. No multiple-document editing is claimed.

Effects are draggable modeless XP windows; the waveform remains selectable.
Enter submits OK and Escape cancels. Safe selection/transport shortcuts remain
active behind effects; destructive shortcuts wait until they close. Inputs retain
normal typing keys. EQ handles use the SVG screen transform for pointer coordinates.
Noise Reduction: select a noise-only pause, open the tool, Capture noiseprint,
Ctrl+A or reselect, Preview, OK. The window stays open. The capture checkbox stays
checked until Preview/OK, captures first and uses the newly published profile.
Capture needs an explicit selection; errors appear inside the window.
Right-click/long press offers edit actions, Select All, Play and Properties.
Pinch zoom, overview pan and wheel/Ctrl+wheel remain available. Toolbars wrap.

| Shortcut | Action |
| --- | --- |
| Ctrl+N / O / S | New / Open / Save |
| Ctrl+Z / Ctrl+Y or Ctrl+Shift+Z | Undo / Redo |
| Ctrl+X / C / V | Cut / Copy / Paste |
| Delete / Ctrl+T | Delete / Trim-Crop |
| Ctrl+A | Select All |
| Space | Play / Stop |
| Home / End | Seek start / end |
| Shift+Home / Shift+End | Extend selection to start / end |
| Up / Down | Zoom in / out |
| Ctrl+L | Loop |
| M | Marker at cursor/playhead |
| Ctrl+Shift+P | Properties |
| F1 | Keyboard help |

## Restoration Pro

One extra classic row is on by default, toggleable in View > Toolbars > Restoration Pro.
Buttons have original 16x16 artwork, plain tooltips and Tools/Process/Insert menu
counterparts. Processing dialogs have Preset, Preview, Bypass, OK, Cancel and Help.
Measurements, lists and searches run immediately or open their own windows.

- DeHum: auto 50/60 Hz choice, detected harmonics only, Q/count controls.
- DeHiss: profile-free broadband reduction, 0-6 dB, protecting stable musical
  harmonics. Noise Reduction instead uses a manually captured noiseprint.
- DeClipper: constrained AR interpolation of short flattened peaks, adjustable
  threshold. Long peaks and file boundaries may remain unrepaired.
- DeClicker/DeCrackler: separate click sensitivity, width and blended crackle pass.
- Loudness Meters: worker EBU R128/BS.1770 trace read at the live playhead: 400 ms
  momentary, 3 s short-term, gated integrated LUFS and four-phase FIR true peak.
  Integrated means document start to playhead, not accumulated listening through
  seeks/loops. Before 400 ms there is no reading. This is not a certified meter.
- Normalize to LUFS: gated integrated meter sets gain. Limiting is a separate
  explicit operation; peaks can exceed full scale.
- Statistics: per-channel peak/RMS, DC, full-scale sample count, zero crossings.
- Find Clipping/Glitch: next flat peak/detected click, wrapping at end. Search
  includes flat peaks below full scale; Statistics counts full scale only.
- Auto Trim/Crop: threshold and retained padding, whole-document operation.
- Markers/regions: M or Insert creates entries; Regions List selects, renames,
  deletes. Entries follow structural edits and Undo/Redo. Extract regions offers
  separate float WAV downloads; browser multiple-download permission may be needed.
- Repair: Copy Other Channel, linear boundary Interpolate, or Replace from the
  preceding equal-length segment. Only the chosen channel changes. Needs at most
  50 ms with clean boundaries; other-channel copy needs stereo.
- Channel Converter: stereo/mono, mono/stereo, swap, balance, individual gain,
  polarity, left/right only. Layout changes process the whole document.

Existing EQ/filter, compressor/limiter, WSOLA stretch/pitch, spectral edits, reverse,
DC, Auto Restore/Vinyl and sequential batch remain. Restoration is local DSP.
Behavior reference: [2026 repair manual](https://cdn.borisfx.com/borisfx/Documentation/soundforge/2026/en/content/proonly/repair.htm).
No vendor code, icons or logos were copied. ARA and VST/native plug-in hosting are
unavailable in this browser app; no commercial plug-ins are hosted. Multichannel
editing/recording up to 32 channels is deferred. Import/edit/export stays mono/stereo.

## Render As and storage

Render As retains rate and original WAV depth when known, otherwise float working
depth. WAV16/24/f32, MP3 CBR/V0-V2, FLAC16/24, selection-only, mono and bandlimited
sinc resampling are available. TPDF dither defaults on for 16-bit output and can be
disabled. Resampling applies no hidden limiter or gain reduction. Known full-scale
peaks produce an integer-output warning; conversion can introduce more overshoot.
Render and Save are separate for native picker user activation. Properties/status
distinguish original WAV depth from float working depth; compressed/older sources
without metadata say unknown.

Preserve swar-studio-v1, swar-studio-* OPFS, preference keys, .swarproj,
swar-ffmpeg-core-v1 and /NBSS/. Changing identifiers would orphan saved data.
A project file references local PCM, not embedded audio or a portable backup.
Immutable sources are content-addressed by rate/per-channel SHA-256, so identical
reopens reuse PCM. Copy overwrites one clipboard slot. Paste first retains an
immutable deduplicated asset, so later copies cannot change saved history.
File > Delete project confirms deletion, removes the project/recent shortcut and
collects PCM unreferenced by any remaining source/history, including redo. The
clipboard slot is kept. Settings > Clear local data removes temporary media and
shortcuts while preserving Studio projects and audio. Keep originals/exports backed up.

The worker owns replay, previews, peaks, spectra, profiles and measurements. The
cache holds at most three snapshots/128 MiB, separate from source/current PCM.
Cancel terminates workers; later actions reload persisted audio. Full PCM/effect
temporaries remain memory intensive. Loudness adds a full-length energy prefix
array. No streaming renderer/low-end phone memory guarantee is claimed. Interrupted
writes can leave unused assets until later project deletion. Separate tabs should
not edit/delete the same local projects concurrently.

## Review and verification

All 16 confirmed and 15 pending review-partial.json entries were accepted after
code inspection and regression execution. None was rejected. Two confirmed icon
entries describe one defect. The modal report overstated reopenings, but its
interaction defect was real. Legacy seam flags now replay sample-exact edits.
Tests cover exact stereo edits, zeros, short clips, history, RIFF format metadata,
pause/loop/seek, SRC without limiting, dither, generated-WAV restoration/clean
preservation, repair, annotations, conversion and LUFS agreement with the existing
integratedLoudness. Browser tests cover typed End, noiseprint/apply, Restoration Pro,
storage, empty files, extraction, cancellation, batch and Android-sized layout.
Desktop screenshots at 1366x768: test-fixtures/generated/studio.png,
studio-protools.png, studio-menu.png, studio-about.png. studio-phone.png captures
412x915 Chrome Android emulation. Gitignored screenshots were visually inspected.
Hardware Android, installed PWA and listening on historical recordings remain
unverified. The phone capture uses Edge/Chromium touch emulation with an Android
Chrome user agent, not physical Android hardware.

Final verification on 2026-12-10, port 5179:

| Command | Actual result |
| --- | --- |
| npx.cmd tsc -b | Passed |
| npx.cmd vitest run | 119 tests passed in 24 files; 30 Studio tests in 5 files |
| SUITE=studio npx playwright test -c playwright.suites.config.ts --repeat-each=10 --retries=0 | 80/80 passed, 8 scenarios repeated ten times, 5.4 minutes |
| npx playwright test | Video: 8/8 passed |
| npx playwright test -c playwright.suites.config.ts | Audio: 3/3 passed |
| BASE_PATH=/NBSS/ npx vite build | Passed; 33 PWA precache entries |

Git Bash commands used MSYS_NO_PATHCONV=1. Video/audio checks used the existing
C:/pinokio/bin/miniconda/Library/bin/ffmpeg.exe and ffprobe.exe through FFMPEG_PATH
and FFPROBE_PATH. The local web core was prepared with scripts/copy-ffmpeg-core.mjs.
Initial missing-fixture/core environment failures were resolved before these final
runs. A cold Vite dependency reload and exact dropdown-label lookup were also
diagnosed before the successful repeated Studio run.

New files: DSP studioTools.ts; Studio TimeField.tsx, Measurements.tsx, Regions.tsx,
annotations.ts; regression tests tools.test.ts, playback.test.ts, export.test.ts.
All changes remain in the working tree. No commit was attempted.
