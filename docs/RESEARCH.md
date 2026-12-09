# Research findings (verified 2026-12-09 by research agents; sources cited inline)

## repos

## Repo evaluation for an old Hindi film song restoration app (browser/Android)

I read all pages with WebFetch on 2026-12-09. I downloaded or ran nothing.

| # | Repo | What it contains | Code licence | Model licence | Last push | Verdict |
|---|---|---|---|---|---|---|
| 1 | NVIDIA/diffusion-audio-restoration (A2SB) | Real PyTorch source (`main.py`, `diffusion.py`, `networks.py`, `inference/`, `corruption/`, Dockerfile) | NVIDIA Source Code License, **non-commercial** (research/evaluation only) | NVIDIA OneWay **NonCommercial** | 2025-08-13 | **REFERENCE-ONLY** |
| 2 | carlkim-1089/SpectraLayers-Pro-… | README only. Download link to an external share URL. Topic `spectralayers-pro-free` | None | n/a | 2026-11-26 (created the same day) | **AVOID** (likely malware or piracy lure) |
| 3 | dotsilicon/audio-doctor | README and EULA only. No source. Closed-source Windows freeware | Proprietary EULA (no repo licence) | n/a | 2026-07-14 | **AVOID** for integration (cannot embed it) |
| 4 | blackkiller-ham/GoldWave-Latest-Patch | README only. "Download" button to an unrelated redirector domain | None | n/a | 2025-11-24 (created the same day) | **AVOID** (likely malware or piracy lure) |
| 5 | JusperLee/Apollo | Real source (`look2hear/`, `inference.py`, `train.py`, tests, macOS ARM docs) | CC BY-SA 4.0 | CC BY-SA 4.0 tag, but trained on **non-commercial** data | 2026-08-24 | **REFERENCE-ONLY** |
| 6 | gburlet/audio-restore | Real MATLAB source: AR and sinusoid+AR click detection and interpolation (Godsill and Rayner) | MIT | n/a | 2022-09-19 | **USE** (as an algorithm to port) |
| 7 | morluto/rea | Large TypeScript/Node MCP reverse-engineering toolkit (npm `rea-agents`) | MIT (third-party parts keep their own licences) | n/a | 2026-12-09 | **AVOID** (off-topic) |

### Details

**1. NVIDIA A2SB**
- **What it does:** a diffusion Schrödinger-bridge model for 44.1 kHz music. The documented tasks are bandwidth extension and inpainting (filling gaps). Declipping and denoising are not documented. These fit the "band-limited" problem only. ([repo](https://github.com/NVIDIA/diffusion-audio-restoration))
- **Licence:** code is research/evaluation only, and commercial use goes through NVIDIA licensing ([LICENSE](https://github.com/NVIDIA/diffusion-audio-restoration/blob/main/LICENSE)). The model is under the OneWay NonCommercial licence ([HF card](https://huggingface.co/nvidia/audio_to_audio_schrodinger_bridge)).
- **Size and hardware:** the HF repo is 6.79 GB ([files](https://huggingface.co/nvidia/audio_to_audio_schrodinger_bridge/tree/main)). It needs a CUDA GPU with torch/lightning. Exact GPU requirements are UNVERIFIED.
- **Fit:** it cannot run in a browser or on a phone, and it cannot ship in a product. It is useful only as a server-side research benchmark.

**2. SpectraLayers "Suite"**
- It has no code, no licence and no releases. It was created and pushed within one minute. The download goes off-GitHub, and the tags look like SEO bait aimed at "free" commercial software ([repo](https://github.com/carlkim-1089/SpectraLayers-Pro-Spectral-Audio-Editor-Suite), [API](https://api.github.com/repos/carlkim-1089/SpectraLayers-Pro-Spectral-Audio-Editor-Suite)).
- This is the typical pattern of a malware lure. The real SpectraLayers is commercial software from Steinberg. I did not open the link, so what it serves is UNVERIFIED.

**3. Audio Doctor**
- **What it claims:** header and timestamp repair, skipping corrupt packets, and hiss, clipping and DC-offset reduction. The methods are not documented. It runs on Windows only and bundles FFmpeg.
- **Licence:** the EULA says freeware, not open source. It forbids reverse engineering and forbids redistributing or bundling the software ([EULA](https://github.com/dotsilicon/audio-doctor/blob/main/Audio_Doctor_EULA.txt), [repo](https://github.com/dotsilicon/audio-doctor)).
- **Trust:** it has 1 star and an unknown publisher (dotsilicon.com). It is not obvious piracy, but it offers nothing you can integrate. If anyone wants to try it, they should get it only from the vendor page.

**4. GoldWave "Latest-Patch"**
- It has a README only, a "Download" button to `flowrdo.com` (not GoldWave's site), and the word "Patch" in the name. It falsely claims "official resources" ([repo](https://github.com/blackkiller-ham/GoldWave-Latest-Patch), [API](https://api.github.com/repos/blackkiller-ham/GoldWave-Latest-Patch)).
- It is a strong crack or malware red flag. Real GoldWave is commercial shareware from goldwave.com.

**5. Apollo**
- **What it does:** band-sequence generative restoration of lossy MP3 to near-lossless. It is trained on simulated MP3 at 24–128 kbps ([repo](https://github.com/jusperlee/apollo)). That damage is different from analog hiss, crackle and hum, so a domain mismatch is likely.
- **Licence:** CC BY-SA 4.0 for both code and weights, with no non-commercial clause ([LICENSE](https://github.com/JusperLee/Apollo/blob/main/LICENSE), [HF](https://huggingface.co/JusperLee/Apollo)).
  - **Training data:** MUSDB18-HQ and MoisesDB. MUSDB18-HQ is explicitly non-commercial ([Zenodo](https://zenodo.org/records/3338373)), so commercial use of the weights is legally doubtful. MoisesDB terms are UNVERIFIED.
  - **ShareAlike:** applies to adaptations of the code and model, which is awkward for a closed-source app.
- **Weights file:** `pytorch_model.bin` is 66.5 MB. HF flags it as pickle with 14 imports, so it can execute code on load ([files](https://huggingface.co/JusperLee/Apollo/tree/main)). Load it with `weights_only=True` or convert it to safetensors.
- **Hardware:** runs on CUDA, Apple MPS or CPU, with chunked inference. At about 66 MB an ONNX/TFLite export is plausible, but that is UNVERIFIED.
- **Fit:** a good architecture reference. Only consider fine-tuning it yourself on your own data.

**6. gburlet/audio-restore**
- Six MATLAB files: `clickdetect`, `declick`, `arModel`, `ARinterpolate`, `sinModel`, `sinARdeclick`. They implement the classic declick method from Godsill and Rayner ([repo](https://github.com/gburlet/audio-restore), [API](https://api.github.com/repos/gburlet/audio-restore)).
- MIT licence, no model, runs on CPU only. It is inactive since 2022, but the algorithm is stable.
- **Fit:** directly relevant to the crackle and clicks on 78 rpm and LP transfers. It is light enough to port to JS, WASM or Kotlin. Dependencies are not listed, so whether it needs MATLAB toolboxes is UNVERIFIED.

**7. morluto/rea**
- An MCP/CLI toolkit for reverse-engineering binaries, apps and firmware. It has no audio-restoration features ([repo](https://github.com/morluto/rea)).
- **Odd numbers:** the API reports about 494k stars and 119k forks for a repo created 2026-04-14 ([API](https://api.github.com/repos/morluto/rea)). That is anomalous and may mean the stars are inflated.
- **Installer:** setup runs `install.sh` or `npx rea-agents`, so arbitrary code would run on install.
- **Legal:** reverse engineering commercial restoration tools would conflict with their EULAs (for example, Audio Doctor section 4g). Not needed for this project.

### Bottom line
- **Use:** only #6 (MIT click/crackle AR interpolation), ported to WASM or Kotlin.
- **Reference only:** #1 and #5. Neither can ship commercially as-is:
  - #1 is explicitly non-commercial and needs a GPU.
  - #5 is CC BY-SA on non-commercial training data, with an unsafe pickle checkpoint.
- **Avoid:** #2 and #4 (likely malware or crack lures, never open their links), #3 (closed source, no redistribution) and #7 (off-topic, odd metrics).
- **Still missing:** none of these covers hiss, hum or clipping in a form you can ship. That needs separate permissively licensed DSP or models.

## models

## AI audio restoration: feasibility for a browser and Android app with an optional server

**Verdict:** None of the high-quality music restorers can run on-device today. Keep the core DSP-only. Expose **Apollo** as the optional server-side "Enhanced AI mode", with **htdemucs** alongside it for vocal and stem isolation. **A2SB is ruled out by its licence for any commercial use.** I only read pages; I did not download or run anything. Timings marked *est.* are my own estimates, not published figures.

### Comparison

| Model | Fixes | Licence (code / weights) | Size / compute | 4-min 44.1k song | Web (ONNX/WebGPU/WASM) | Android | Music or speech |
|---|---|---|---|---|---|---|---|
| **A2SB** (NVIDIA) | Bandwidth extension and inpainting of missing segments, 44.1 kHz [1] | NVIDIA Source Code License, **Non-Commercial** / NVIDIA OneWay **NonCommercial** [1][2] | 565M params; 50 steps for bandwidth extension, 200 for inpainting; about 3 s windows with 50% overlap; the paper mentions a "gaming GPU with ~10G" [3] | *est.* many minutes on a 10–24 GB GPU (about 160 windows × 50 steps); no runtime is reported [3] | Unrealistic (565M-param diffusion) | Unrealistic | Music [1] |
| **Apollo** | MP3/lossy-codec restoration, trained on 24–128 kbps [4][5] | **CC BY-SA 4.0** (repo LICENSE and HF card) [6][7]. Commercial use allowed with attribution and ShareAlike on adapted weights. Training-data licence UNVERIFIED | **16.54M params**; 53.23 ms per 1 s of 44.1 kHz audio on a GPU (model not named) [5] | about **13 s on GPU** (from [5]); *est.* a few minutes on CPU | Plausible (about 66 MB fp32, *est.*). No ONNX export exists; feasibility UNVERIFIED | Plausible but unproven; would need chunking [4] | Music [4] |
| **htdemucs** (Demucs v4) | Source separation (vocals, drums, bass, other; a 6-stem variant exists) | MIT. Repo archived Jan 2025; a fork is maintained [8] | 3 GB VRAM minimum, about 7 GB at defaults; CPU takes about 1.5× track length [8] | about 6 min on CPU [8]; seconds on GPU (*est.*) | **Proven**: an ONNX port supports WebGPU/WebNN execution [9]; a WASM demo did a 7-min track in about 41 min, or about 9 min with 8 workers [10] | Feasible via ONNX Runtime, but heavy (81 MB fp16 weights [10]) | Music |
| **DeepFilterNet 2/3** | Real-time noise suppression, 48 kHz [11] | MIT or Apache-2.0, code and weights [11] | Small and real-time; has a real-time/LADSPA version [11] | Faster than real time (*est.*) | **Proven**: community ONNX exports exist and run in onnxruntime-web, but the STFT/ERB DSP must be reimplemented in JS [12] | Realistic | **Speech only** [11]. *Est.*: it would likely suppress music as noise |
| **resemble-enhance** | Speech denoising and enhancement, including bandwidth extension; trained on 44.1 kHz speech | MIT [13][14] | Not stated (UNVERIFIED) | UNVERIFIED | Unlikely (diffusion-based enhancer, *est.*) | Unlikely | Speech |
| **VoiceFixer** | Noise, reverb, low resolution (2–44.1 kHz), clipping | MIT [15] | Uses a 44.1 kHz vocoder; Docker image about 10 GB [15] | UNVERIFIED | Unlikely | Unlikely | Speech only [15] |
| **AudioSR** | Super-resolution of any input to 48 kHz | Code MIT [16]; `audiosr_basic` weights tagged Apache-2.0 [17] | Diffusion with 50 DDIM steps by default; VRAM UNVERIFIED [16] | *est.* slow (minutes on GPU) | Unrealistic | Unrealistic | General audio, including music; it also ships a speech checkpoint [16] |

ONNX Runtime Web supports wasm, WebGPU, WebNN and WebGL backends. Every ONNX operator runs under WASM, but only a subset runs on the GPU backends. Microsoft's own docs advise server inference for models too large for client hardware [18].

### Recommendation

1. **Browser and Android core:** keep the EQ, de-click and limiter in DSP only. Optionally add DeepFilterNet3 through onnxruntime-web as a **speech or voice-memo denoiser**. Do not apply it to full music mixes.
2. **Enhanced AI mode (server):**
   - **Apollo** is the primary restorer for "MP3/streaming rip → fuller sound". It is small, fast, targets music and allows commercial use.
     - The CC BY-SA licence means you must credit it.
     - Any converted or fine-tuned weights you distribute must also be CC BY-SA.
     - Before shipping it commercially, check the licences of its training data (MUSDB18-HQ, MoisesDB); I could not verify them.
   - **htdemucs** handles "isolate vocals / remove vocals" (MIT).
3. **A2SB:** only for non-commercial or research builds, or after NVIDIA grants a licence [1]. Its quality for bandwidth extension and gap filling could be the best of the group, but its size and licence rule it out by default.
4. **Later, on-device:** try an ONNX export of Apollo (with STFT done outside the graph, as demucs.onnx does [9]) for WebGPU and Android. Treat this as an experiment, not a commitment.

### Minimal HTTP API (async jobs, CORS restricted to your GitHub Pages origin)

```
GET  /v1/capabilities
  -> {models:[{id:"apollo",tasks:["codec_restore"]},{id:"htdemucs",tasks:["separate"]}],
      max_upload_mb:50, max_duration_s:600}

POST /v1/jobs            (multipart: file=<audio>, task=codec_restore|separate,
                          model=apollo|htdemucs, options={"stems":["vocals"],"output":"flac"})
  -> 202 {job_id, status:"queued"}

GET  /v1/jobs/{id}       -> {status:"queued|running|done|error", progress:0-1, error?,
                             outputs:[{name:"restored", url:"/v1/jobs/{id}/outputs/restored"}]}
GET  /v1/jobs/{id}/outputs/{name}   -> audio/flac (or audio/wav)
DELETE /v1/jobs/{id}     -> 204   (purge immediately; also auto-expire after about 1 h)
```

- **Auth:** a bearer token (`Authorization: Bearer <token>`).
- **Errors:** 413 for oversize uploads and 429 for rate limits.
- **Client fallback:** if `/capabilities` is unreachable, the client hides the mode and falls back to DSP.
- **Chunking:** stays server-side. Apollo supports chunking with crossfades [4]; Demucs has a segment option [8].

### Sources
[1] https://github.com/NVIDIA/diffusion-audio-restoration
[2] https://huggingface.co/nvidia/audio_to_audio_schrodinger_bridge
[3] https://arxiv.org/html/2501.11311
[4] https://github.com/JusperLee/Apollo
[5] https://arxiv.org/html/2409.08514
[6] https://github.com/JusperLee/Apollo/blob/main/LICENSE
[7] https://huggingface.co/JusperLee/Apollo
[8] https://github.com/facebookresearch/demucs
[9] https://github.com/sevagh/demucs.onnx
[10] https://github.com/sevagh/free-music-demixer (the WASM code is MIT; it says its own hosted weights are proprietary, so use Meta's MIT weights instead)
[11] https://github.com/Rikorose/DeepFilterNet
[12] https://huggingface.co/kimtos-labs/denoiser-dfn3 ; https://workadventu.re/tech/building-an-easy-to-use-browser-noise-suppression-library-in-an-audio-worklet/ (seen in search results only)
[13] https://github.com/resemble-ai/resemble-enhance
[14] https://huggingface.co/ResembleAI/resemble-enhance
[15] https://github.com/haoheliu/voicefixer
[16] https://github.com/haoheliu/versatile_audio_super_resolution
[17] https://huggingface.co/haoheliu/audiosr_basic
[18] https://onnxruntime.ai/docs/tutorials/web/

## video

## Fact check: browser + Android video joiner

### a) Mediabunny
| Item | Finding | Source |
|---|---|---|
| Licence | MPL-2.0 | https://github.com/Vanilagy/mediabunny ; https://registry.npmjs.org/mediabunny/latest |
| Version | 1.66.5 (npm "latest") | https://registry.npmjs.org/mediabunny/latest |
| Resize/rotate | Conversion API supports "transmuxing, transcoding, resizing, rotation", crop and trim. `CanvasSink` takes `width/height/fit/rotation/flip/crop/poolSize`. `VideoSample.transform({width,height,fit})`, `draw()` and `drawWithFit()` are also available | https://mediabunny.dev/guide/media-sinks ; https://mediabunny.dev/guide/packets-and-samples |
| Multi-input concat | No built-in concat. `Conversion` with `composable: true` lets several conversions target one `Output`, but the docs don't say how timestamps are offset between inputs. The safe route is to do it yourself: decode each input, call `setTimestamp`, then re-encode | https://mediabunny.dev/guide/converting-media-files |

Pipeline, using API names from the docs:
```ts
const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
const vt = await input.getPrimaryVideoTrack(); const at = await input.getPrimaryAudioTrack();
const dur = await input.computeDuration(); // vt.getRotation(), vt.getDisplayWidth()
const vSrc = new VideoSampleSource({ codec: 'avc', quality: new Quality({ bitrate: 2.5e6 }) });
const aSrc = new AudioSampleSource({ codec: 'aac', quality: new Quality({ bitrate: 128e3 }) });
const handle = await showSaveFilePicker(); const writable = await handle.createWritable();
const output = new Output({ format: new Mp4OutputFormat({ fastStart: false /* or 'fragmented' */ }),
                            target: new StreamTarget(writable, { chunked: true }) });
output.addVideoTrack(vSrc, { frameRate: 30 }); output.addAudioTrack(aSrc); await output.start();
for await (const s of new VideoSampleSink(vt).samples()) {
  const r = await s.transform({ width: 1280, height: 720, fit: 'contain' }); s.close();
  r.setTimestamp(r.timestamp + offset); await vSrc.add(r); r.close(); }
for await (const s of new AudioSampleSink(at).samples()) { s.setTimestamp(s.timestamp + offset); await aSrc.add(s); s.close(); }
offset += dur; /* next clip */ await output.finalize();
```
Sources: https://mediabunny.dev/guide/reading-media-files , /media-sources , /media-sinks , /writing-media-files , /packets-and-samples

- **Low RAM output.** `StreamTarget` writes `{data, position}` chunks to a WritableStream and works with `FileSystemWritableFileStream`. Each chunk must be written at its given byte offset. `chunked: true` buffers chunks of 16 MiB by default. Use `BufferTarget` only for files under about 100 MB. Multi-track output buffers packets until every track reaches a given timestamp, so interleave video and audio in chunks of about 10 s rather than running video then audio for a whole clip. The loop above does all video, then all audio, so restructure it that way. Source: https://mediabunny.dev/guide/writing-media-files
- **`fastStart` options.** `false` puts metadata at the end and is "Fastest and uses the least memory". `'in-memory'` holds all chunks in RAM, so avoid it. `'reserve'` needs `maximumPacketCount`. `'fragmented'` stays lightweight at any size and is append-only, but some players can't seek fMP4. Source: https://mediabunny.dev/guide/output-formats
- **Encodability checks.** `canEncode('avc')` (checked at 1280x720), `canEncodeVideo(codec, {width,height,frameRate,quality})`, `canEncodeAudio('aac', {numberOfChannels, sampleRate, quality})`, `getFirstEncodableVideoCodec([...])`, `getFirstEncodableAudioCodec([...])`, `getEncodableVideoCodecs(...)`. Custom encoders are added with `CustomAudioEncoder`/`CustomVideoEncoder` plus `registerEncoder()`. Source: https://mediabunny.dev/guide/supported-formats-and-codecs
- **AAC fallback.** The docs say "In some browsers, AAC encoding is not supported by WebCodecs." Use `@mediabunny/aac-encoder` and call `registerAacEncoder()` only when `canEncodeAudio('aac')` is false. It is FFmpeg's native AAC encoder built to WASM (LGPL-2.1+, no GPL or nonfree parts, `--disable-pthreads`) and runs in a blob: Worker. Its CSP needs `'wasm-unsafe-eval'`. Other extensions: `@mediabunny/mp3-encoder`, `flac-encoder`, `ac3`. Sources: https://github.com/Vanilagy/mediabunny/blob/main/packages/aac-encoder/README.md ; supported-formats page above
- **Where AAC encoding works (MDN).** Not supported in Firefox on any platform, or in any browser on desktop Linux. Supported in Safari 26+. Chrome on Windows and macOS is not excluded. Chrome Android is not named either way, so treat it as UNVERIFIED and check at runtime. Source: https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection

### b) ffmpeg.wasm 0.12
| Item | Finding | Source |
|---|---|---|
| Licence | `@ffmpeg/ffmpeg` and the repo are MIT. `@ffmpeg/core` "follows the same licenses as FFmpeg and its external libraries". A GPL obligation from bundled x264 is likely but not stated (UNVERIFIED) | https://ffmpegwasm.netlify.app/docs/faq ; https://github.com/ffmpegwasm/ffmpeg.wasm |
| Single-thread | `@ffmpeg/core@0.12.10` loads with only `coreURL`/`wasmURL`. Only `core-mt` needs SharedArrayBuffer (and so COOP/COEP), and it adds `workerURL` | https://ffmpegwasm.netlify.app/docs/getting-started/usage |
| Self-host | `load({coreURL, wasmURL, workerURL, classWorkerURL})`. `classWorkerURL` points to `ffmpeg.worker.js`. Same-origin URLs can be used directly, and `toBlobURL` is only needed for cross-origin files | types.ts: https://raw.githubusercontent.com/ffmpegwasm/ffmpeg.wasm/main/packages/ffmpeg/src/types.ts |
| WORKERFS | `mount(FFFSType.WORKERFS, { files: [...], blobs: [...] }, '/mnt')` and `unmount(path)`. Needs ffmpeg 0.12.10+ and core 0.12.4+ | types.ts above; usage page |
| Memory | "2GB ... a hard limit in WebAssembly", which may become 4 GB later | FAQ |
| Speed | "much slower than native". The mt build is about 2x faster than single-thread. No benchmark figures published, so any realistic speed is UNVERIFIED | FAQ |

**coi-serviceworker.** It adds COOP/COEP through a service worker and names GitHub Pages as a use case. Limits: it reloads the page on first visit, must be served from your own origin (not bundled, not from a CDN), and needs HTTPS. `coepCredentialless` and `coepDegrade` both default to true. Licence MIT. It is not tested on GitHub Pages and per-browser support (Safari) is UNVERIFIED. Source: https://github.com/gzuidhof/coi-serviceworker

### c) Browser support (MDN browser-compat-data)
- **VideoEncoder:** Chrome, Chrome Android and WebView Android 94; Safari 16.4; Firefox 130; Firefox Android no. Source: https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/VideoEncoder.json
- **AudioEncoder:** Chrome, Chrome Android and WebView 94; Safari 26; Firefox 130; Firefox Android no. Source: https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/AudioEncoder.json
- **H.264 and AAC actually encoding in WebView on a given device:** UNVERIFIED. The W3C codec registrations say implementers are not required to support them. Probe with `canEncodeVideo` or `isConfigSupported`. Source: https://www.w3.org/TR/webcodecs-avc-codec-registration/
- **`showSaveFilePicker`:** Chrome 86, Chrome Android 132. WebView is a BCD "mirror" entry, so real WebView behaviour is UNVERIFIED. Safari and Firefox: no. Needs user activation and HTTPS. Fall back to a Blob download or OPFS. Sources: https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/Window.json ; https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker
- WebCodecs needs no COOP/COEP; MDN only says it needs a secure context.

### d) Android native
- **Media3 Transformer.** Apache-2.0 (https://github.com/androidx/media). Latest stable is 1.11.1 (Sep 10 2026); 1.12.0-rc01 is the release candidate. minSdk is 23 since 1.9.0, and 1.12.0-alpha01 says "Increase Gradle `minSdk` to 24". Source: https://developer.android.com/jetpack/androidx/releases/media3
- **Concatenation:** `EditedMediaItemSequence.withAudioAndVideoFrom(listOf(item1, item2, …))`, then `Composition.Builder(seq).build()`, then `transformer.start(composition, path)`. Source: https://developer.android.com/media/media3/transformer/composition
- **Constraints:** every item with audio must output 16-bit PCM with the same channel count (use `ToInt16PcmAudioProcessor` or `ChannelMixingAudioProcessor`). Missing tracks are filled with silence or blank video. Output is MP4 with at most one video and one audio track. Source: https://developer.android.com/reference/androidx/media3/transformer/Transformer
- **Resize and progress:** a composition-level `Presentation` effect sets resolution. Use `setVideoMimeType(...)` and `getProgress(ProgressHolder)`. Sources: https://developer.android.com/media/media3/transformer/getting-started ; composition page
- **`@capacitor/filesystem` (docs show v9).** Binary data goes in as base64 (`writeFile` or `appendFile`). Large files "may require" `android:largeHeap="true"`. `readFileInChunks` exists since 7.1.0. `ExternalStorage` is not accessible on Android 11+. `Documents` on Android 11+ only reaches files the app created. `downloadFile` is deprecated in favour of `@capacitor/file-transfer`. A per-file size limit is UNVERIFIED. Source: https://capacitorjs.com/docs/apis/filesystem
- **`@capacitor-community/media`.** v9 is for Capacitor 8 and `@8` for Capacitor 7. `saveVideo({path, albumIdentifier (required on Android), fileName})` takes a URL, data URI or local path. Licence, MediaStore/Downloads behaviour and size limits are UNVERIFIED. Source: https://github.com/capacitor-community/media
- **Writing straight to Downloads through MediaStore:** no verified Capacitor 7/8 plugin found. Plan on a small custom native plugin.
