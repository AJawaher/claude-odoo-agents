// Voice-over: read "say:" lines from storyboard.md, synthesise them with Piper (offline TTS),
// time each beat during the recording, then build a narration track, an SRT file and an MP4.
//
// Tools are found via env vars, then PATH, then known local folders:
//   PIPER_DIR   folder with piper/piper(.exe) and voices/  (default: <repo>/.piper, created by tools/setup-piper)
//   PIPER_VOICE voice name                                  (default: en_US-lessac-medium)
//   FFMPEG_DIR  folder with ffmpeg / ffprobe                (default: PATH, then the winget install folder on Windows)
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

// winget installs ffmpeg under %LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_*\ffmpeg-*\bin
function wingetFfmpegDirs() {
  if (process.platform !== 'win32') return [];
  const pk = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Microsoft', 'WinGet', 'Packages');
  if (!fs.existsSync(pk)) return [];
  const out = [];
  for (const p of fs.readdirSync(pk).filter((d) => d.startsWith('Gyan.FFmpeg'))) {
    for (const b of fs.readdirSync(path.join(pk, p))) out.push(path.join(pk, p, b, 'bin'));
  }
  return out;
}

function findTool(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const dirs = [];
  if (process.env.FFMPEG_DIR) dirs.push(process.env.FFMPEG_DIR);
  dirs.push(...(process.env.PATH || '').split(path.delimiter).filter(Boolean));
  dirs.push(...wingetFfmpegDirs());
  for (const d of dirs) {
    const f = path.join(d, exe);
    if (fs.existsSync(f)) return f;
  }
  throw new Error(`${name} not found. Install ffmpeg (Windows: winget install Gyan.FFmpeg, Linux: apt install ffmpeg, macOS: brew install ffmpeg) or set FFMPEG_DIR.`);
}

function piperPaths(root) {
  const dir = process.env.PIPER_DIR || path.resolve(root, '..', '..', '.piper');
  const voice = process.env.PIPER_VOICE || 'en_US-lessac-medium';
  const exe = path.join(dir, 'piper', process.platform === 'win32' ? 'piper.exe' : 'piper');
  const model = path.join(dir, 'voices', `${voice}.onnx`);
  for (const f of [exe, model, `${model}.json`]) if (!fs.existsSync(f)) throw new Error(`Piper file missing: ${f} (run tools/setup-piper.ps1 or tools/setup-piper.sh, or set PIPER_DIR)`);
  return { exe, model, voice };
}

// Reads  - `id` say: "text"  lines from the "## Lesson NN" section of storyboard.md.
function loadScript(storyboardFile, lessonNo) {
  const md = fs.readFileSync(storyboardFile, 'utf8');
  const start = md.search(new RegExp(`^## Lesson ${lessonNo}\\b`, 'm'));
  if (start < 0) throw new Error(`Lesson ${lessonNo} not found in ${storyboardFile}`);
  const rest = md.slice(start + 3);
  const next = rest.search(/^## /m);
  const section = next < 0 ? rest : rest.slice(0, next);
  const items = [];
  for (const m of section.matchAll(/^\s*-\s*`([\w-]+)`\s*say:\s*"(.+)"\s*$/gm)) items.push({ id: m[1], text: m[2].trim() });
  if (!items.length) throw new Error(`No "say:" lines found for lesson ${lessonNo}`);
  const ids = new Set();
  for (const it of items) { if (ids.has(it.id)) throw new Error(`Duplicate narration id ${it.id}`); ids.add(it.id); }
  return items;
}

function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`Not a WAV: ${file}`);
  let off = 12, fmt = null, data = null;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { channels: b.readUInt16LE(off + 10), sampleRate: b.readUInt32LE(off + 12), bits: b.readUInt16LE(off + 22) };
    if (id === 'data') data = b.subarray(off + 8, off + 8 + size);
    off += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error(`Bad WAV: ${file}`);
  if (fmt.bits !== 16 || fmt.channels !== 1) throw new Error(`Expected 16-bit mono WAV: ${file}`);
  return { ...fmt, data, durationMs: Math.round((data.length / 2 / fmt.sampleRate) * 1000) };
}

function writeWav(file, sampleRate, pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, pcm]));
}

// Synthesises every line (cached by text + voice) and writes manifest.json. Run BEFORE recording,
// so the recording knows how long each line lasts.
function synthesize(items, outDir, root) {
  outDir = path.resolve(outDir); // Piper runs with its own cwd, so paths must be absolute
  fs.mkdirSync(outDir, { recursive: true });
  const { exe, model, voice } = piperPaths(root);
  const lengthScale = process.env.PIPER_LENGTH_SCALE || '1.05'; // slightly slower than default, for clarity
  const manifestFile = path.join(outDir, 'manifest.json');
  const old = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : { clips: [] };
  const clips = items.map((it, i) => {
    const hash = crypto.createHash('sha1').update(`${voice}|${lengthScale}|${it.text}`).digest('hex').slice(0, 12);
    const file = `${String(i + 1).padStart(2, '0')}-${it.id}.wav`;
    const full = path.join(outDir, file);
    const cached = old.clips.find((c) => c.id === it.id && c.hash === hash && c.file === file);
    if (!cached || !fs.existsSync(full)) {
      const r = spawnSync(exe, ['--model', model, '--output_file', full, '--length_scale', lengthScale, '--sentence_silence', '0.25'],
        { input: it.text, cwd: path.dirname(exe), encoding: 'utf8' });
      if (r.status !== 0 || !fs.existsSync(full)) throw new Error(`Piper failed for "${it.id}": ${r.stderr || r.error}`);
    }
    const w = readWav(full);
    return { id: it.id, text: it.text, file, hash, sampleRate: w.sampleRate, durationMs: w.durationMs };
  });
  const manifest = { voice, lengthScale: Number(lengthScale), generated: new Date().toISOString(), clips,
    totalSpeechMs: clips.reduce((s, c) => s + c.durationMs, 0) };
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  return manifest;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Times the beats during the recording. beat(id) first waits until the previous line has finished
// (plus a short gap), so a line is never cut off by the next one, then starts the new line.
class Narrator {
  constructor(manifest, { dry = false, gapMs = 400 } = {}) {
    this.byId = Object.fromEntries(manifest.clips.map((c) => [c.id, c]));
    this.order = manifest.clips.map((c) => c.id);
    this.dry = dry; this.gapMs = gapMs; this.t0 = null; this.busyUntil = 0; this.events = [];
  }
  start() { this.t0 = Date.now(); }
  now() { return Date.now() - this.t0; }
  async waitFree(extraMs = 0) {
    const ms = this.busyUntil + extraMs - this.now();
    if (ms > 0 && !this.dry) await sleep(ms);
  }
  async beat(id) {
    const c = this.byId[id];
    if (!c) throw new Error(`Narration id "${id}" is not in storyboard.md`);
    if (this.events.some((e) => e.id === id)) throw new Error(`Narration id "${id}" used twice`);
    if (this.events.length) await this.waitFree(this.gapMs);
    const startMs = this.now();
    this.events.push({ id, startMs, endMs: startMs + c.durationMs, file: c.file, text: c.text });
    this.busyUntil = startMs + c.durationMs;
  }
  // Wall-clock waits drift slightly under load: "finish" waits for the last line + a tail.
  async finish(tailMs = 1200) { await this.waitFree(tailMs); this.endMs = this.now(); }
  check() {
    const missing = this.order.filter((id) => !this.events.some((e) => e.id === id));
    const outOfOrder = this.events.map((e) => e.id).join() !== this.order.filter((id) => !missing.includes(id)).join();
    return { missing, outOfOrder };
  }
}

// Builds one mono WAV with every clip placed at its start time (offsetMs shifts all clips).
function buildTrack(events, narrDir, outFile, totalMs, offsetMs = 0) {
  const clips = events.map((e) => ({ ...e, wav: readWav(path.join(narrDir, e.file)) }));
  const rate = clips[0].wav.sampleRate;
  const lastEnd = Math.max(...clips.map((c) => c.startMs + offsetMs + c.wav.durationMs));
  const total = Math.max(totalMs || 0, lastEnd + 500);
  const pcm = Buffer.alloc(Math.ceil((total / 1000) * rate) * 2);
  for (const c of clips) {
    if (c.wav.sampleRate !== rate) throw new Error('All clips must have the same sample rate');
    const at = Math.max(0, Math.round(((c.startMs + offsetMs) / 1000) * rate)) * 2;
    c.wav.data.copy(pcm, at, 0, Math.min(c.wav.data.length, pcm.length - at));
  }
  writeWav(outFile, rate, pcm);
  return total;
}

// SRT: one cue per sentence (long sentences split at a comma), timed proportionally to length.
function srtTime(ms) {
  ms = Math.max(0, Math.round(ms));
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}
function splitText(text) {
  const out = [];
  for (const s of text.match(/[^.!?]+[.!?]+["']?|\S[^.!?]*$/g) || [text]) {
    let t = s.trim();
    while (t.length > 84) {
      const commas = [...t.matchAll(/, /g)].map((m) => m.index + 1);
      if (!commas.length) break;
      const cut = commas.reduce((a, b) => (Math.abs(b - t.length / 2) < Math.abs(a - t.length / 2) ? b : a));
      out.push(t.slice(0, cut).trim()); t = t.slice(cut).trim();
    }
    if (t) out.push(t);
  }
  return out;
}
function wrap(t) {
  if (t.length <= 42) return t;
  const mid = t.length / 2; let best = -1;
  for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return best < 0 ? t : `${t.slice(0, best)}\n${t.slice(best + 1)}`;
}
function writeSrt(events, outFile, offsetMs = 0) {
  const cues = [];
  for (const e of events) {
    const parts = splitText(e.text), chars = parts.reduce((s, p) => s + p.length, 0);
    let t = e.startMs + offsetMs; const dur = e.endMs - e.startMs;
    for (const p of parts) { const d = (dur * p.length) / chars; cues.push({ s: t, e: t + d, text: wrap(p) }); t += d; }
  }
  fs.writeFileSync(outFile, cues.map((c, i) => `${i + 1}\n${srtTime(c.s)} --> ${srtTime(c.e)}\n${c.text}\n`).join('\n'), 'utf8');
  return cues.length;
}

function probeDurationMs(file) {
  const r = spawnSync(findTool('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { encoding: 'utf8' });
  const d = parseFloat(r.stdout);
  return Number.isFinite(d) ? Math.round(d * 1000) : null;
}

// Video + narration -> MP4 (H.264 + AAC). Audio is padded with silence to the video length.
function mux(videoFile, wavFile, mp4File) {
  const r = spawnSync(findTool('ffmpeg'), ['-y', '-v', 'error', '-i', videoFile, '-i', wavFile,
    '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'medium',
    '-af', 'apad', '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-shortest', '-movflags', '+faststart', mp4File], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
}

module.exports = { findTool, loadScript, synthesize, Narrator, buildTrack, writeSrt, mux, probeDurationMs, readWav };
