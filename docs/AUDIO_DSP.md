# Swar Studio audio restoration

The public, synchronous DSP contract is exported by `src/features/audio/dsp/index.ts`.
It accepts native-rate, planar mono/stereo Float32 audio and never touches the DOM.
`analyze`, `buildSettings` and `restore` match `ARCHITECTURE.md`. Input samples are
validated; restoration copies its input and returns warnings and measured stage timings.

## Signal path and choices

1. Detect clipped plateaux before filtering can round them off. If enabled, apply
   −3 dB headroom, then reconstruct short clipped gaps under sign/level constraints.
2. Repair isolated clicks using AR residual detection and LSAR interpolation.
3. Remove electrical DC with a 5 Hz first-order high-pass (subtract the channel mean
   on files shorter than one second). Doing this after plateau detection preserves
   the evidence needed for declipping.
4. Notch only confirmed mains harmonics, then apply conservative spectral denoising.
5. Apply minimal low/high cuts and optional small shelves/presence adjustments.
6. Optional, linked RMS dynamics control, followed by balance/mono preservation.
7. Optional silence trim and explicitly synthetic bandwidth extension.
8. Measure integrated loudness, apply gain toward the target, then run linked
   lookahead limiting and FIR true-peak verification. Peak safety always runs,
   including at zero intensity; it can keep the result below the loudness target.

No neural model, network service, generated progress timer, or invented original
performance is used. Analysis, DSP, resampling, WAV parsing/encoding and envelope
calculation execute in workers. Web Audio playback and its required AudioBuffer
copies live on the main thread; those copies are yielded between buffer groups.

## Presets and automatic adaptation

| Parameter | Gentle | Balanced (default) | Strong |
|---|---:|---:|---:|
| Maximum spectral reduction | 6 dB | 10 dB | 16 dB |
| Vocal-band reduction ceiling | 78% of selected reduction | 78% | full selected reduction |
| Compressor | off | ratio up to 1.5:1 | ratio up to 2:1 |
| Warmth shelf at full intensity | 0 dB | +0.4 dB | +0.8 dB |
| Presence at full intensity | 0 dB | 0 dB | +0.5 dB |
| Silence trimming | off | off | off |
| Synthetic extension | off | off | off |
| Loudness target / peak ceiling | −16 LUFS / −1 dBTP | same | same |

Default intensity is 65%. Reduction is additionally scaled by estimated SNR;
hum and clipping modules require detected evidence. Click sensitivity grows with
estimated click density, capped conservatively. The high cut follows measured
bandwidth with margin; it stays above 6 kHz unless meaningful content ends below
5 kHz. Low cut varies from 25–35 Hz. All boosts stay well below +1.5 dB. Stereo
balance correction only attenuates the louder channel when imbalance exceeds 1 dB
(12 dB maximum correction). Correlation above 0.98 enables a mono fold; two-channel
output is then bit-identical dual mono. Export can explicitly create a mono file.
Module overrides intentionally allow a listener to depart from the automatic decision.

## Algorithms and references

### FFT and overlap-add

An iterative radix-2 butterfly kernel uses cached bit reversals and twiddle tables,
with Float64 real/imaginary work arrays. Real input has conjugate symmetry. FFT size
is the nearest power of two to `2048 * sampleRate / 48000`: 2048 at both 44.1 and
48 kHz. Periodic square-root Hann analysis/synthesis windows overlap by 75%.
Four squared windows sum to two; negative-start and final zero-padded frames
preserve boundary samples. Frame storage is reused rather than retaining the STFT.
Unity reconstruction is tested below −100 dB relative RMS error, including unaligned
file ends. See Julius O. Smith's [overlap-add STFT treatment](https://ccrma.stanford.edu/~jos/sasp/Overlap_Add_OLA_STFT_Processing.html).

### Analysis and its uncertainty

All-channel frame RMS ranks quiet frames; the tenth percentile gives the reported
noise-floor level. At most 64 of the quietest 10% of frames contribute per-bin median
power (with exponential-median correction); a local spectral median suppresses
harmonic contamination. Up to 512 distributed frames estimate long-term power.
This bounds spectrum memory independently of song length. SNR compares estimated
noise with remaining power. A quiet musical frame is **not guaranteed noise-only**;
continuous music, changing noise and dense harmonics can bias this estimate. It
must be presented as an estimate, and a Studio-supplied profile can replace it.

Bandwidth requires power within 45 dB of the spectral peak **and** above four times
the estimated noise floor. Goertzel measurements compare 50/60 Hz and up to eight
harmonics with ±7 Hz neighbours, rejecting peaks less than 12 dB above neighbours
or below both absolute and programme-relative energy floors. Hum analysis samples a central two-second
region; intermittent/drifting hum can be missed. DC, demeaned L/R correlation,
channel RMS balance, flat peak runs, click density and 10 ms RMS silence boundaries
provide the other report fields. Analysis is diagnostic, not a forensic judgement.

### Loudness, oversampling and peak control

The integrated meter implements K weighting, 400 ms energy blocks, 100 ms hops,
−70 LUFS absolute gating and a second gate 10 LU below the absolute-gated mean.
The analog shelf/RLB prototypes are bilinear transformed with frequency prewarping
at the input sample rate. At 48 kHz their coefficients reproduce Annex 1; they are
not a fixed 48 kHz table reused at other rates. Shorter-than-400 ms inputs use their
available samples as a documented short-clip extension; this is not a certified
programme loudness measurement. Silence returns negative infinity. Only mono/stereo
are accepted, avoiding ambiguous surround/LFE channel weights. References:
[ITU-R BS.1770-4](https://www.itu.int/rec/R-REC-BS.1770-4-201510-S/en),
[De Man filter implementation](https://github.com/BrechtDeMan/loudness.py),
[reference coefficient derivation](https://github.com/csteinmetz1/pyloudnorm/blob/master/pyloudnorm/iirfilter.py).

True peak uses a four-phase interpolator (original samples plus three fractional
phases), with 32 Blackman-windowed sinc taps per fractional phase and zero-padded
boundaries. The limiter links channels with a 5 ms lookahead maximum, 1 ms smoothed
gain attack and 120 ms release, plus immediate first-sample safety. It then measures
FIR true peak and applies a common residual safety attenuation if necessary. The
FIR is our approximation, not the exact Annex 2 coefficient table or a certified
true-peak meter; tests include a shifted fs/4 sine and the output ceiling. Loudness
gain is capped at +30 dB. Peak limiting can lower the achieved integrated level.

### AR click repair and clipped peaks

This is a TypeScript adaptation of the Godsill/Rayner AR residual and LSAR approach
demonstrated in Gregory Burlet's [MIT audio-restore](https://github.com/gburlet/audio-restore).
See its [interpolation](https://github.com/gburlet/audio-restore/blob/master/ARinterpolate.m)
and [detector](https://github.com/gburlet/audio-restore/blob/master/clickdetect.m).
Copyright (c) 2022 Gregory Burlet. The complete permission notice is retained in
[`LICENSE-audio-restore.txt`](../src/features/audio/LICENSE-audio-restore.txt).

Detection fits order-24 autocorrelation/Levinson AR models in 2048-sample blocks
with context. Bidirectional prediction residuals, a robust MAD threshold and a
local residual crest gate and physical waveform-curvature check distinguish isolated impulses from distributed percussion
attacks. Flags dilate by one sample. Only gaps up to 2.5 ms are repaired; longer
events and boundaries are left intact. This deliberately misses some broad pops.

Interpolation minimizes squared AR residual over known and missing samples.
The banded Toeplitz AR operator forms gap-sized normal equations, solved by
Cholesky without an explicit inverse. A covariance refit excludes corrupted
equations; model order adapts downward if clean context is too short for order 24.
Clipped runs are at least three same-sign samples within 0.1% of the maximum or
at/above 0.999. After headroom, LSAR uses projected coordinate iterations to require
the original sign and magnitude at least the clipped level. Counts of repaired and
skipped runs are logged. Extremely damaged peaks remain approximate; wide/long
clipping is intentionally not reconstructed. Naturally flat musical peaks can
look like clipping: the toggle and listening check matter.

### Spectral noise reduction

A decision-directed a priori SNR estimate feeds a Wiener gain, retaining the noisy
phase. Its lower bound is set by selected reduction; gain smoothing uses separate
attack/release behaviour and a three-bin frequency kernel. Long-term tonal-peak
neighbourhoods receive additional protection, as do 150 Hz–5 kHz bins in Gentle
and Balanced. Oversubtraction is confined above 6 kHz. This trades some residual
noise for less musical noise and less lost vocal/harmonium energy. It is a Wiener
implementation, **not** a claimed full log-MMSE estimator. Method background:
[Cohen, decision-directed estimation](https://webee.technion.ac.il/Sites/People/IsraelCohen/Publications/icassp04.pdf).

`settings.denoise.profile` is an optional Float32 array of **power**, not dB or
magnitude: exactly `fftSize(sampleRate)/2+1` bins from an unnormalised FFT using
the same square-root Hann window. Negative/nonfinite profiles and incorrect lengths
are rejected. Noise profiles must come from noise-only audio at the same rate/window.

### Filters, dynamics, trim and synthetic extension

Notches (Q 30–60 in typical use), low/high cuts, a small warmth shelf and presence
peak use [RBJ bilinear biquad formulae](https://webaudio.github.io/Audio-EQ-Cookbook/audio-eq-cookbook.html).
Notches are installed only for harmonics independently detected in the actual input.
The compressor uses a linked 40 ms RMS detector, 50 ms gain attack and 350 ms release,
without makeup gain. Trimming retains the selected padding and applies 10 ms fades;
the worker returns its start offset so A/B playback stays aligned. Silence produces
zero output throughout DSP. No dither is added until intentional PCM16 export.

Extension high-passes a nonlinear `tanh` residual above the measured bandwidth,
limits its upper range and mixes it at very low level. It creates new harmonics;
it is not recovery. It is off in every preset and prominently labelled synthetic.

### Sample-rate conversion and files

Rate conversion uses a Blackman-windowed sinc table with 1024 fractional phases,
64 source taps, and expanded support/anti-alias cutoff for downsampling. Duration
is rounded to the nearest output sample. Resampled export is peak-checked again.
See Smith's [bandlimited interpolation notes](https://ccrma.stanford.edu/~jos/resample/).
Upsampling is never labelled lossless recovery or hi-res improvement.

Mediabunny's installed `Input`, `BlobSource`, `ALL_FORMATS` and `AudioSampleSink`
decode to f32-planar in a worker, preserving its reported rate and packet timing.
PCM WAV parsing also works without WebCodecs. Browser fallback uses
`OfflineAudioContext` at the native rate read from Mediabunny when possible; if the
rate could not be read, a visible warning reports the potential 48 kHz resampling.
Last fallback uses self-hosted ffmpeg to f32 WAV, parsed in a worker. Corrupt input
ends in a friendly error. Recordings longer than 30 minutes trigger a memory warning.

WAV encoding supports PCM16 with TPDF dither, PCM24 and f32, with chunk bounds and
sample validation on parsing (PCM8/32 integer and extensible PCM also accepted).
RIFF output above 4 GB is rejected. MP3 uses local libmp3lame at CBR 128–320 kbps or
V0–V2; FLAC accepts 16/24-bit. All ffmpeg virtual files and progress listeners are
cleaned up. Preparing and saving are separate user actions so `saveBlob` can open a
native picker under fresh user activation. Cancelling save keeps the prepared file.
MP3 at the offered bitrates is restricted to 32/44.1/48 kHz to prevent silent encoder
resampling. Other native rates default to a displayed 44.1/48 kHz conversion with a
note; WAV/FLAC retain the original rate. Codec padding can slightly extend decoded
compressed files (about 43 ms on the synthetic AAC/M4A fixture).

## Worker lifecycle and playback

`AudioWorkerClient.analyze(audio)` transfers input ownership, caches the source in
the worker and returns transferred playback buffers/report/visuals. `restore(settings)`
processes that cached source, returning a transferred result without re-sending the
song for every slider change. One job can run at a time. The page queues only the
latest settings while retaining the previous playable output. Progress counts
completed DSP stages or actual decoded/encoded frames; it does not estimate time.

Synchronous DSP exposes checkpoints for embedding/testing. A browser worker cannot
receive a cancel message while executing synchronous JS. Consequently client
`cancel()` sends the typed cancel message **and terminates** the worker immediately,
including mid-block, without SharedArrayBuffer or cross-origin isolation. Re-analysis
reloads its source before the next restore. Decode/export workers similarly terminate
on abort. ffmpeg commands use their signal cancellation support. The public client
must be disposed when its owning view unmounts.

Playback starts both Web Audio sources on one clock, seeks them together, and ramps
source gains across 30 ms when A/B changes. Loudness match attenuates the louder
version to the quieter measured LUFS; it never boosts to match. Trim offsets align
the original source. A new result pauses playback at its previous position. Two
HiDPI waveform canvases use worker envelopes and respond to taps/arrow keys; the
average spectrum plots original/result/noise on log frequency. A live spectrum is
not implemented. Small devices retain a fixed bottom transport.

## Verification and performance

Commands (Windows uses `npx.cmd` to avoid PowerShell's npm.ps1 policy):

```text
npx.cmd tsc -b
npx.cmd vitest run tests/audio --disableConsoleIntercept
npx.cmd vite build
node scripts/gen-audio-fixtures.mjs
npx.cmd vite preview --host 127.0.0.1 --port 4173 --strictPort
node tests/audio/browser-smoke.mjs
npx.cmd vite --host 127.0.0.1 --port 5173 --strictPort
node tests/audio/codecs-smoke.mjs
```

The final Node run passed **30 tests in five files**, covering signal, settings,
file I/O, worker lifecycle and performance. `tsc -b` and the production Vite build
also passed.
It measured 50/50 injected impulses
with zero false positives, over 10 dB click error improvement, 82.36 dB improvement
on the simple clipped-sine case, and 7.74 dB denoising SNR improvement with −0.01 dB
fundamental level change. The very large sine repair improvement is a predictable
synthetic AR case, not evidence of equivalent repair on recorded music.
The clean percussive test passes its two-detection limit; the richer vibrato harmonic
fixture has zero click detections and no hum flag.

The production Chrome browser smoke run passed desktop/mobile import, transport,
A/B keys, seeking, loudness-match/loop toggles, preset updates, trimming,
WAV/MP3/FLAC export and compressed re-import. It also passed cancellation/resume,
cancelling the ten-minute import, corrupt-file rejection, no horizontal mobile
overflow and ≥40 px comparison buttons, without page errors. A separate dev-server
check generated AAC/M4A/OGG/Opus locally through ffmpeg and decoded each at its
native rate (44.1 kHz, or 48 kHz for Opus). Screenshots under `tests/audio/artifacts`
are generated and ignored. Android hardware/native saving has not been verified.

The measured 60 s, 44.1 kHz stereo Balanced chain (DC, clicks, hum, denoise, EQ,
dynamics, stereo, loudness, limiter; no detected clipping) took **7.29 s**, extrapolating
to **36.5 s for five minutes**. Analysis took another 4.22 s for the 60 s fixture.
The performance test logs each stage and fails above a 120 s five-minute restoration
equivalent. Extrapolation is not a five-minute mobile benchmark, nor a guarantee on
other hardware; browser decoding/plotting/export are additional costs.

The fixture generator writes clean, hissy/bandlimited + mains/crackle, clipped,
isolated pops, ten-minute and corrupt fixtures under gitignored
`test-fixtures/generated/audio/`. These are synthetic and clear of recording rights.

## Boundaries and human acceptance

Wow/flutter correction is **not implemented**. Future work could estimate a stable
pitch trajectory and carefully correct time-varying speed, validated on sustained
harmonium and vocals. Other omissions: neural reconstruction, source separation,
reverberation removal, streaming whole-song DSP, RF64 WAV and certified meter tests.
Long songs require multiple full PCM/playback copies and can exhaust phone memory.
The advanced Studio interface itself belongs to its separate workstream; it can use
the DSP contract and supply a noise profile.

Signal tests cannot prove that restoration has no audible artefacts. A human must
listen to legally usable old Hindi film transfers on headphones and a speaker:

- Begin with loudness matching enabled. Compare Gentle and Balanced before Strong.
- Check sibilants and breath: no lisping, softened consonants or added brightness.
- Check tabla attacks: no missing strokes, smeared edges or false click repairs.
- Check harmonium sustain and strings: steady timbre, no chirps or fluctuating holes.
- Check reverb tails and pauses: no watery/underwater swirls or gated ambience.
- Check bass and mains removal: less hum without weakening the musical bass line.
- Check clipped passages: fewer flat edges without invented harsh overshoots.
- Check mono: centered image, identical output channels; no artificial widening.
- Check trim boundaries and loops: no chopped pickup notes, tails or boundary clicks.
- Check exports in an independent player, including native rate, duration and levels.

Record material, preset/intensity, modules changed and the preferred A/B result.
If the restored version sounds metallic, watery or unnaturally bright, lower the
intensity or disable denoise/extension. Human listening acceptance remains outstanding.

## Handoff

Only audio-owned paths were edited; no dependencies or shared helpers were changed.
The final commit could not be created in this restricted session: `git add` cannot
create the shared worktree metadata file `.git/worktrees/C/index.lock` (permission
denied, outside the writable roots). The lead must stage these audio-owned paths
and commit on `task/C` from an environment with Git metadata write access:

```text
git add -- src/features/audio src/pages/AutoRestorePage.tsx tests/audio scripts/gen-audio-fixtures.mjs docs/AUDIO_DSP.md
git -c user.name="Swar Studio Dev" -c user.email=dev@localhost commit -m "Implement local audio restoration engine and automatic workflow" -m "Co-Authored-By: Codex <noreply@openai.com>"
```

Human listening acceptance and Android device/native-save verification remain with
the lead. Synthetic signal and desktop Chrome results do not replace those checks.
