Run `node scripts/gen-video-fixtures.mjs` with system FFmpeg/ffprobe on PATH.
Optional `FFMPEG_PATH` and `FFPROBE_PATH` point to existing installations.
Generated files live in `generated/`, already ignored by the app's root .gitignore.
The clips are red/440 Hz (4s), green/880 Hz portrait (3s), blue/silent (3s), plus corrupt random bytes.
