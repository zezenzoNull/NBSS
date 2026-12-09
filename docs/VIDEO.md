# Video joiner and compressor

## Implemented workflow

`VideoJoinerPage.tsx` provides file selection/drop, three concurrent metadata probes,
thumbnails, sortable touch/mouse/keyboard handles, independent up/down buttons, removal,
validated second-based trims and a sequential original-clip preview. Corrupt files stay
visible with an error badge and are excluded from output. Duplicate filenames are safe.
Projects above 20 clips, 30 minutes or about 1 GB input receive an advisory warning.

Small / Balanced / High use 480 / 720 / 1080 short-side pixels and 1 / 2.5 / 5 Mbps
H.264, with 96 / 128 / 160 kbps AAC. Custom supports 360–1080 pixels, 0.5–12 Mbps,
24/25/30/60 fps, 64–256 kbps audio, audio removal and contain/cover. Output orientation
uses a majority of rotated display dimensions; ties are landscape. The largest source
short side caps output resolution, rounded down to an even size. The other side is
an even approximation to 16:9. Smaller source clips may still be enlarged to the common
canvas. The UI reports the cap, estimated output size and available browser quota.

## Engines and contract

`types.ts` implements the architecture's ClipInfo / JoinSettings / JoinProgress /
VideoEngine interfaces. OutputSink concretizes the architecture's illustrative sink:
it carries a serializable destination descriptor and a main-thread completion callback.
The descriptor contains a **FileSystemFileHandle**, an OPFS filename, or a buffer request.
A writable stream is never posted between threads.

`engine/index.ts` selects native when available, otherwise WebCodecs if the shared API
check and a worker-side AVC encode check pass at the actual output dimensions, otherwise
FFmpeg. The page's Advanced panel can force WebCodecs or FFmpeg. The native engine returns
false from isSupported and reports a useful error if invoked directly; Media3 integration
remains future work.

### WebCodecs / Mediabunny 1.66

`engine/join.worker.ts` is a module worker. Probing uses Input, BlobSource, ALL_FORMATS,
computeDuration, display dimensions/rotation, codec metadata and up to 120 packets for
the frame-rate estimate. CanvasSink extracts a small JPEG at 10% of the duration. A
thumbnail decoder failure does not discard readable metadata needed by FFmpeg.

One Output, Mp4OutputFormat with fastStart false, VideoSampleSource AVC and optional
AudioSampleSource AAC span the entire project. AVC support is checked before opening
the writer. If native AAC encoding is unavailable, the installed AAC encoder extension
is dynamically imported and registered, then tested again. The extension is not loaded
for ordinary native AAC exports.

Each clip has concurrent VideoSampleSink and AudioSampleSink loops. A producer gate
limits their advance to one second apart: merely starting two independent loops could
still let one track fill the muxer's packet buffers. Samples are closed in finally
blocks and inputs disposed after every clip. Video draws onto a black OffscreenCanvas;
Mediabunny's drawWithFit applies rotation/flip/pixel aspect ratio before contain or cover.

The streaming frame planner drops surplus source frames and holds the previous canvas
through gaps. It emits round(trimmed duration × fps) frames. Timestamps follow output
ticks within each clip; the boundary frame duration is adjusted to finish at the exact
trim boundary rather than accumulating per-clip rounding drift. Consequently arbitrary
fractional trims can produce a slightly shorter/longer frame at a join.

`engine/audioConvert.ts` mixes decoded PCM to stereo and linearly resamples to planar
48 kHz floats, on an absolute sample clock. Packet placement clips overlaps and inserts
silence into gaps. Clips with no audio and short audio tracks receive generated silence;
excess audio is trimmed. Absolute rounded project sample boundaries avoid accumulating
rounding error across clips. 5.1 assumes FL/FR/FC/LFE/SL/SR, folds center/LFE into both
sides, routes surrounds to their side and normalizes coefficients to avoid clipping.
This is a modest linear resampler, not a high-quality band-limited mastering resampler;
high-frequency downsampling and unusual channel layouts deserve listening checks.

Progress comes from successfully encoded packet timestamps, using the slower track,
with an elapsed-time throughput ETA. Finalization is a distinct phase. Cancellation
aborts the output, disposes the input, aborts its writable and removes partial OPFS output.
The main thread permits five seconds for cleanup before terminating an unresponsive
worker. Screen Wake Lock is requested during export and reacquired on visibility return
when supported; device policy can deny it.

### FFmpeg fallback

`engine/ffmpeg.ts` uses the shared self-hosted single-threaded wasm worker. WORKERFS mounts
Blob-backed File aliases, avoiding whole-input copies into MEMFS and filename collisions.
The tested filter graph performs trims, timestamp reset, scale/pad or scale/crop, setsar,
fps conversion, yuv420p, video tail padding, 48 kHz stereo audio conversion/padding, and
bounded anullsrc for silent clips before concat. Encoding is libx264 veryfast + AAC,
with fast-start MP4. Log time= values drive actual progress and ETA. Each export removes
its stable log handler via off; cancellation resets/terminates the shared wasm instance.

Inputs are mounted, but **output resides in wasm memory**, then an output Uint8Array/Blob.
The UI warns about slow speed and the approximately 2 GB wasm memory limit, recommends
Small and input below about 1 GB. Actual feasible output is smaller than the limit because
decoders, filters and copies also require memory. Cancelling FFmpeg resets the shared
instance, so concurrent audio exports using that instance should not run alongside it.

## Storage and file lifetime

1. When supported outside Capacitor, the export click invokes showSaveFilePicker before
   codec work or long awaits. Its handle goes to the worker, which opens createWritable
   and writes StreamTarget chunks at their byte positions. Chunking is 4 MiB. No complete
   encoded MP4 is held in application JS memory. Cancelling the picker stops the export.
2. Otherwise the worker writes a unique OPFS temporary file with the same streaming target.
   The main thread obtains its disk-backed File and passes it to shared saveBlob. The
   deterministic `?e2e=1` flag bypasses pickers and requests an anchor download instead.
3. If OPFS is unavailable/denied, BufferTarget is the last resort. The UI warns when the
   estimated output exceeds 300 MB. There is no guarantee such exports fit device RAM.

Quota is queried before encoding; free space below 1.3× the estimated output is warned
about. Estimates use (video + enabled audio bitrate) × duration / 8 × 1.02, not an exact
size promise. Writer failures receive actionable storage/memory/permission messages.

**Important lifetime detail:** an OPFS-backed File becomes unreadable when its entry is
deleted, even when a blob URL still exists. This was caught by the Edge test. Successful
OPFS output therefore stays until the result is replaced, Start new is clicked, or the
route unmounts, allowing the preview and Save again to keep working without an RAM copy.
Those paths revoke URLs and remove the temp entry. Failed/cancelled exports remove it
immediately. An abrupt browser/process kill may leave an orphan OPFS file; automatic
crash-recovery sweeping is not implemented. A newly selected OS file can remain as an
empty placeholder after cancellation, depending on browser picker behavior.

Thumbnails, trim previews, sequential-preview sources and result URLs are revoked on
their respective cleanup paths. Download URLs expire after 60 seconds, allowing the
browser time to consume the file. Capacitor saving uses the shared chunked native saver;
native MediaStore/Media3 video handling is not implemented here.

## Browser support and verification

Use HTTPS or localhost. Runtime codec checks, rather than browser names alone, determine
the selected engine. Edge/Chromium is expected to use WebCodecs when its H.264 encoder and
input decoders work. Other browsers/WebViews can use FFmpeg when WebCodecs or target AVC
encoding is missing. Unsupported source codecs can still require manually forcing
FFmpeg or converting the source. This worktree was tested with **installed Windows Edge**;
no browser download was used. Safari, Firefox Android, Android Chrome/WebView and the APK
have not been exercised on devices. AAC-extension fallback was not forced in this run.

Validation commands (PowerShell uses npx.cmd):

```powershell
$env:FFMPEG_PATH = 'C:/pinokio/bin/miniconda/Library/bin/ffmpeg.exe'
$env:FFPROBE_PATH = 'C:/pinokio/bin/miniconda/Library/bin/ffprobe.exe'
node scripts/gen-video-fixtures.mjs
npx.cmd tsc -b
npx.cmd vitest run
npx.cmd vite build
npx.cmd playwright test e2e/video.spec.ts --reporter=line
# Optional: repeat both output-validation tests against the built app on port 5180
$env:VIDEO_PREVIEW = '1'
npx.cmd playwright test e2e/video.spec.ts --grep 'joins reordered mixed' --reporter=line
```

FFmpeg/ffprobe can instead be on PATH. The fixture generator downloads nothing and creates
ignored files under test-fixtures/generated: red 1280×720/30 fps/4s/440 Hz, green portrait
720×1280/25 fps/3s/880 Hz, blue 640×480/24 fps/3s/no audio, and corrupt random bytes.
The self-hosted FFmpeg core must already be provisioned by the app's shared setup.

The 24 Node unit tests cover preset limits/size math, rotated orientation/even sizes/caps,
drop/duplicate planning and exact counts, 44.1→48 kHz sine frequency/amplitude, channel
mixing, silence, packet boundary rounding, mixed-audio FFmpeg filters/log parsing and
log-listener removal. The Edge suite validates both engines' real saved outputs with
ffprobe and error-free FFmpeg decode, including 10s duration, one H.264 + one AAC track,
encoded color order, positioned 880/440 Hz tones and the silent tail. It also checks
fractional trim/no-audio export, buffer fallback, sequence navigation/removal, active
cancellation/retry, OPFS cleanup, a structured-cloned real file handle, Auto fallback,
and 20 mixed clips totaling 67s (2,010 frames, audio/video duration within 0.04s).

The OS save dialog itself is not automated: its test substitutes a real OPFS file handle,
then verifies the worker writes a valid playable file to it. No 20–30 minute export was
measured. Playwright artifacts (outputs, screenshots, traces, measurement.json) are under
ignored test-results/.

Recorded results: TypeScript build passed; Vitest 6 files / 24 tests passed; production
Vite build passed; default Edge suite 8 tests passed in 55.4s. Both production-preview
output-validation tests also passed (using the bundled workers and self-hosted wasm).
On this restricted Windows session, Playwright's managed preview-server shutdown hung
after both browser tests completed; stopping only the spawned Vite preview helper let
the runner exit successfully. Export measurements exclude that teardown delay.

## Measured speed

2026-12-09, Windows x64 build 10.0.26300, Intel i7-12700H (20 logical processors),
15.6 GiB RAM, installed headless Edge, 412×915 viewport, Small quality. The three
short static-color fixtures total 10s and about 103 KiB; timing includes export click
through download/result readiness, excluding metadata probing.

| Engine | Elapsed | Media / wall time | Output duration | Output bytes |
|---|---:|---:|---:|---:|
| WebCodecs | 1.680s | 5.95× | 10.005333s | 135,181 |
| FFmpeg single-thread wasm | 4.464s | 2.24× | 10.000000s | 107,194 |

The additional production-preview run measured 1.144s (8.74×) for WebCodecs and
4.390s (2.28×) for FFmpeg, with the same output sizes/durations. Run-to-run variation
includes browser/encoder warm-up and competing machine activity.

These tiny static fixtures compress unusually easily. They do not predict motion-heavy
phone footage, thermal throttling, software-codec devices or 30-minute projects.

## Manual release checklist

- [ ] 10 real phone clips, mixed landscape/portrait, rotation metadata, variable frame
  rates and 44.1/48 kHz audio; check orientation, lip sync, every seam and final duration.
- [ ] 20 real clips totaling 30 minutes on desktop and Android; observe RAM, storage,
  thermal behavior, elapsed time and ETA; verify the last clip and decode the whole result.
- [ ] Portrait majority, landscape tie, contain vs cover, odd/low source resolutions,
  60 fps, High and Custom limits; confirm output cap and no stretch.
- [ ] Fractional trims near keyframes, video-only clips, late/short audio, 5.1 sound and
  music; listen through joins and compare level/channel placement.
- [ ] Low OPFS quota and low device disk; verify warning before encoding and useful failure
  text. Test the >300 MB memory fallback warning without exhausting a user's device.
- [ ] Real OS picker success/cancel; Downloads save, Save again, replacing a result and
  Start new; route exit; confirm no stale file URLs or active workers.
- [ ] Cancel preparing, mid-clip and finalizing; retry; test long FFmpeg fallback inputs
  with Small quality and confirm shared audio work is not running concurrently.
- [ ] Android Chrome, Firefox Android, installed PWA and Capacitor WebView: select 10/20
  clips from the gallery, background/foreground, denied Wake Lock, screen timeout,
  download/share, low storage and native AAC-extension fallback where needed.

Lead integration: retain the self-hosted core assets and worker ES build setting from
the app shell. Native Media3 and crash-leftover OPFS cleanup remain follow-up work.

## Speed on weaker phones and computers

- **Original · fastest** preset: when every clip has the same codec, size, rotation and stream parameters
  (normal for clips from one phone), the compressed video packets are copied between key frames and only the
  sound is re-encoded. Trims snap to key frames (up to ~2 s). If the clips differ, the export falls back to
  Balanced with a notice. WebCodecs uses Mediabunny `EncodedPacketSink` → `EncodedVideoPacketSource`; FFmpeg
  uses the concat demuxer with `-c:v copy` (and retries as a normal re-encode if the copy fails).
  Measured on 3 × 5 s 1080p30 clips: WebCodecs 0.7 s vs 1.7 s Balanced; FFmpeg 1.6 s vs 15.1 s Balanced.
- Re-encode path draws a decoded frame only when an output frame needs it (60 fps sources at 30 fps skip
  half the scaling work).
- FFmpeg fallback uses x264 `superfast` (`ultrafast` for Small) and bilinear scaling.
- Devices with ≤4 CPU cores or ≤4 GB RAM default to the Small preset.
