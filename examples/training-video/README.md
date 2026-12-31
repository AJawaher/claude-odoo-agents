# Example: narrated training video – Sales (Odoo 19)

Produced end to end by the [`odoo-training-recorder`](../../.claude/agents/odoo-training-recorder.md) agent on an Odoo 19.0 demo database.

| File | What it is |
|---|---|
| [`videos/01-create-confirm-quotation.mp4`](videos/01-create-confirm-quotation.mp4) | **"Sales: create and confirm a quotation"**: 1:52, 1280×720, H.264 + AAC, English voice-over |
| [`videos/01-create-confirm-quotation.srt`](videos/01-create-confirm-quotation.srt) | Subtitles (23 cues) generated from the same timeline |
| [`storyboard.md`](storyboard.md) | Learning goal, steps, on-screen captions and the 16 `say:` narration lines |
| [`lessons/01-create-confirm-quotation.js`](lessons/01-create-confirm-quotation.js) | The Playwright script that drives Odoo and records the video |
| [`lib/overlay.js`](lib/overlay.js) | Title and end cards, caption bar with automatic placement, click highlights, visible cursor |
| [`lib/odoo.js`](lib/odoo.js) | Login (off camera), menu navigation, waits that suit Odoo |
| [`lib/narration.js`](lib/narration.js) | Piper TTS synthesis, beat timing, A/V offset correction, ffmpeg mixing, SRT writer |
| [`narration/.../manifest.json`, `timeline.json`](narration/01-create-confirm-quotation/) | Clip durations and where each line lands in the video |
| [`screenshots/`](screenshots/) | Checkpoint screenshots the agent used to check every step |

## How it works

1. **Storyboard.** Each step has an on-screen caption and a spoken `say:` line.
2. **Synthesis first.** Every line is turned into speech with [Piper](https://github.com/rhasspy/piper), offline and free, and each clip is measured.
3. **Recording in sync.** Playwright drives Odoo with captions, highlights and a visible cursor. Each step stays on screen until its narration has finished plus 0.4 s, so the voice is never cut off.
4. **Mixing.** The clips are placed on one track at their recorded times, corrected for the measured offset between page creation and the start of the video (−35 to −314 ms). ffmpeg then combines them into the MP4, and the SRT is written from the same timeline.
5. **Checking.** Frames are extracted at each line's start and compared with the narration, plus a silence-detect pass. Caption changes land within one frame (±40 ms) of the voice.

## Run it yourself

Prerequisites: Node.js 18+, ffmpeg, an Odoo 17–19 **test** database with demo data, and Piper (`tools/setup-piper.ps1` or `tools/setup-piper.sh` from the repo root).

```powershell
cd examples/training-video
npm install
npx playwright install chromium
# credentials come from environment variables only; never put them in files
$env:ODOO_URL="http://localhost:8069"; $env:ODOO_DB="demo"; $env:ODOO_USER="admin"; $env:ODOO_PASSWORD="admin"
$env:DRY="1"; node lessons/01-create-confirm-quotation.js   # fast dry run: no video, no narration waits
$env:DRY="0"; node lessons/01-create-confirm-quotation.js   # real recording -> videos/*.mp4 + *.srt
```

Optional settings: `PIPER_DIR`, `PIPER_VOICE` (for example `fr_FR-siwis-medium`), `PIPER_LENGTH_SCALE` (default 1.05), `FFMPEG_DIR`, `NARRATE=0` (silent video).

Each run creates and confirms one quotation tagged `[TRAINING]`. It never clicks **Send**.
