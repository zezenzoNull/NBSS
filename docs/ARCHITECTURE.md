# Swar Studio — Architecture & Contracts

One static web app (React 19 + Vite 8 + TypeScript strict + Tailwind 4) that is:
- deployed to **GitHub Pages** (no server needed for any core feature),
- installable as a **PWA**,
- wrapped with **Capacitor** into an Android APK (same bundle, `BASE_PATH=./`).

All media is processed **on the user's device**. The optional AI backend (Phase 5) is a separate
service, off by default, and only used after explicit consent.

## Hard rules for every contributor (human or agent)
1. TypeScript strict; `erasableSyntaxOnly` is on → **no `enum`, `namespace`, or constructor parameter properties**. Use string-literal unions + `as const` objects.
2. Never ship a button that does nothing. Unimplemented = not rendered, or rendered disabled with a tooltip saying why.
3. Heavy work runs in **Web Workers**. Never block the main thread for > 50 ms on long files.
4. Do not load a whole 30-minute video into RAM. Stream: Blob/File slices in, streaming writer out.
5. Do not add npm dependencies without the lead's approval (report the need instead).
6. Shared UI lives in `src/components/ui`. Shared helpers in `src/lib`. Reuse them.
7. Tests prove **processing output**, not just that UI renders.

## Directory ownership
| Path | Owner / purpose |
|---|---|
| `src/App.tsx`, `src/main.tsx`, `src/app/**`, `src/pages/{Home,Settings,Help}Page.tsx`, `vite.config.ts`, `index.html`, `public/**`, `.github/**` | App shell, PWA, deploy |
| `src/components/ui/**`, `src/lib/**` | Shared (lead) — additive changes only |
| `src/features/video/**`, `src/pages/VideoJoinerPage.tsx`, `tests/video/**`, `e2e/video*` | Video joiner |
| `src/features/audio/**`, `src/pages/AutoRestorePage.tsx`, `tests/audio/**` | DSP engine + automatic restoration |
| `src/features/studio/**`, `src/pages/StudioPage.tsx`, `tests/studio/**` | Advanced studio |
| `android/**`, `capacitor.config.ts`, `native/**` | Android packaging + native plugins |
| `server/ai-backend/**` | Optional AI inference service (never required) |

Routes (HashRouter, so GitHub Pages deep links work without 404 tricks):
`/` home · `/audio/auto` · `/audio/studio` · `/video` · `/settings` · `/help`

## Audio engine contract (`src/features/audio`)
Pure DSP lives in `src/features/audio/dsp/*.ts` — **no DOM, no React**, so it runs in workers and
in Vitest under Node. Audio is planar `Float32Array` per channel.

```ts
export interface AudioData { sampleRate: number; channels: Float32Array[] }

export type IssueKind = 'hiss' | 'hum' | 'clicks' | 'clipping' | 'dc' | 'imbalance' | 'lowLevel'
  | 'bandLimited' | 'pseudoStereo' | 'silencePadding'
export interface Issue { kind: IssueKind; severity: 0 | 1 | 2 | 3; detail: string }

export interface AnalysisReport {
  durationSec: number; sampleRate: number; channelCount: number
  isEffectivelyMono: boolean          // L/R correlation > ~0.98
  noiseFloorDb: number                // dBFS of quietest frames
  snrEstimateDb: number
  hum: { baseHz: 50 | 60; strengthDb: number } | null
  clicksPerMinute: number
  clippedRatio: number                // fraction of samples in clipped runs
  bandwidthHz: number                 // highest freq with meaningful energy
  dcOffset: number[]
  integratedLufs: number              // ITU-R BS.1770-4
  truePeakDbtp: number
  balanceDb: number                   // L minus R RMS
  leadingSilenceSec: number; trailingSilenceSec: number
  issues: Issue[]
}

export type Preset = 'gentle' | 'balanced' | 'strong'
export interface RestorationSettings {
  preset: Preset
  intensity: number                   // 0..1, scales every module's strength
  dc: { enabled: boolean }
  hum: { enabled: boolean; baseHz: 50 | 60; harmonics: number; q: number }
  declick: { enabled: boolean; sensitivity: number }          // 0..1
  declip: { enabled: boolean; threshold: number }             // 0..1 of full scale
  denoise: { enabled: boolean; reductionDb: number; smoothing: number; profile?: Float32Array }
  eq: { enabled: boolean; lowCutHz: number; highCutHz: number; warmthDb: number; presenceDb: number }
  dynamics: { enabled: boolean; ratio: number; thresholdDb: number }
  loudness: { enabled: boolean; targetLufs: number; truePeakDbtp: number }
  stereo: { enabled: boolean; balance: boolean; foldToMono: boolean }
  trimSilence: { enabled: boolean; thresholdDb: number; keepSec: number }
  bandwidthExtension: { enabled: boolean; amount: number }    // OFF by default; always flagged as synthetic
}
export interface StepLog { module: string; ms: number; note: string }
export interface RestoreResult { audio: AudioData; warnings: string[]; log: StepLog[] }

analyze(a: AudioData): AnalysisReport
buildSettings(preset: Preset, report: AnalysisReport, intensity?: number): RestorationSettings
restore(a: AudioData, s: RestorationSettings, onProgress?: (p: number, stage: string) => void): RestoreResult
```
Worker: `src/features/audio/worker/restore.worker.ts` with a typed request/response protocol
(`analyze`, `restore`, `cancel`), transferring `Float32Array` buffers (no copies).
Decoding: `AudioContext.decodeAudioData` (main thread) with ffmpeg.wasm fallback for formats the
browser can't decode. Encoding: WAV (own encoder, 16/24/32f), MP3 + FLAC via `src/lib/ffmpeg.ts`.

Restoration philosophy (old Hindi film music): preserve timbre, dynamics and warmth; mono stays mono;
no artificial brightness; denoise conservatively with spectral floor + temporal smoothing to avoid
"musical noise"; bandwidth extension is synthetic, off by default, labelled as such. Comparisons in the
UI are loudness-matched.

## Video engine contract (`src/features/video`)
```ts
export interface ClipInfo {
  id: string; file: File; name: string; sizeBytes: number
  durationSec: number; width: number; height: number; rotation: 0 | 90 | 180 | 270
  fps: number | null; hasAudio: boolean; videoCodec: string | null; audioCodec: string | null
  thumbnailUrl: string | null; trimStartSec: number; trimEndSec: number | null; error?: string
}
export type QualityPreset = 'small' | 'balanced' | 'high' | 'custom'
export interface JoinSettings {
  preset: QualityPreset
  maxHeight: number            // 480 | 720 | 1080 | custom (short side for portrait)
  videoBitrate: number         // bps
  fps: number                  // output constant frame rate
  keepAudio: boolean; audioBitrate: number
  fit: 'contain' | 'cover'     // letterbox vs crop when aspect ratios differ
}
export interface JoinProgress { phase: 'preparing' | 'encoding' | 'finalizing'; clipIndex: number; fraction: number; etaSec?: number }
export interface VideoEngine {
  id: 'webcodecs' | 'ffmpeg' | 'native'
  isSupported(): Promise<boolean>
  probe(file: File): Promise<ClipInfo>
  join(clips: ClipInfo[], s: JoinSettings, out: OutputSink,
       opts: { onProgress: (p: JoinProgress) => void; signal: AbortSignal }): Promise<void>
}
// OutputSink: a FileSystemWritableFileStream (user-picked file, streamed to disk), an OPFS temp file
// (then offered as download), or in-memory Blob as last resort with a size warning.
```
Engine choice: **WebCodecs via Mediabunny** (hardware accelerated, streaming) → **ffmpeg.wasm**
single-thread fallback (slow, memory-bound; warn above ~1 GB total input) → **native Media3**
plugin on Android (Phase 6).

## Platform support (summary — full matrix in `docs/FEATURE_MATRIX.md`)
GitHub Pages / PWA: everything local (DSP restoration, studio, video join via WebCodecs or ffmpeg.wasm).
Android APK: same, plus native file saving; native Media3 joiner is a planned enhancement.
Optional backend: AI restoration (A2SB / Apollo-class models) — needs a GPU server.
