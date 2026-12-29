/**
 * Mixes the reaction voices into assets/audio/reactions/<name>.mp3.
 *
 * Each sound is one or more cuts of a recording, laid over each other and set to
 * one loudness, LEVEL. Loudness is the loudest 0.3 s with the rumble taken out,
 * which is how loud a short sound feels; an average would call a clap with a long
 * tail quiet.
 *
 * The recordings are gitignored: assets/source/REACTION-SOUNDS.md says where each
 * comes from. Numbers are Freesound ids. Needs ffmpeg.
 *
 * Run: node scripts/mix-reaction-sounds.mjs [--wav <dir>]   (--wav also keeps the
 * uncompressed mixes there)
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const AUDIO = join(ROOT, "assets", "audio");
const RAW = join(ROOT, "assets", "source", "raw-reactions");
const RATE = 44100;
/** How loud every reaction is: what the game's first laugh measured, kept when that file went. */
const LEVEL = 0.2634257138749729;
/** Highest sample before the limiter holds it down. */
const PEAK = 0.86;

/** [recording, from (s), to (s), { at: start in the mix (s), db, tempo, pitch (semitones), hp (Hz), out: fade (s) }] */
const MIXES = {
  laugh: [["119450.mp3", 0.34, 1.1, { hp: 90 }]],
  crying: [["240372.mp3", 0.31, 1.73, { hp: 90, out: 0.08 }]],
  angry: [["241560.mp3", 0.11, 1.38]],
  shock: [["341908.mp3", 0.34, 0.65], ["323438.mp3", 0.19, 0.88, { at: 0.32 }]],
  worried: [["worried.wav"]],
  please: [["350593.mp3", 0, 0.68], ["350593.mp3", 0, 0.68, { at: 0.66, pitch: 2, db: -2 }]],
  luckySix: [
    ["sfx/dice.wav", 0, 9, { db: -3 }],
    ["sfx/hop.wav", 0, 9, { db: -2, at: 0.62 }],
    ["397355.mp3", 0, 1.32, { at: 0.62, out: 0.25 }],
  ],
  fire: [["739487.mp3", 0, 1.25, { out: 0.3 }], ["557125.mp3", 0.1, 0.94, { at: 0.46, db: 1 }]],
  cool: [["332604.mp3", 0, 9, { db: -4 }], ["345086.mp3", 0.13, 1.52, { at: 0.16 }]],
  sneaky: [["sneaky.wav"]],
  eyeroll: [["663651.mp3", 0.3, 1.52, { tempo: 1.1 }]],
  dizzy: [["403002.mp3", 0, 1.08, { out: 0.1 }]],
  sleepy: [["sleepy.wav"]],
  love: [["love.wav"]],
  thumbs: [["thumbs.wav"]],
  cheer: [["voice.wav", 12.55, 14.4, { tempo: 1.2 }]],
  gg: [["456966.mp3", 0, 1.62, { out: 0.45 }], ["480686.mp3", 0.2, 1.75, { db: -9, out: 0.5 }]],
};

/** One cut of a recording as mono samples, with its ends faded so it cannot click. */
function cut(file, from = 0, to = 99, o = {}) {
  const path = join(file.startsWith("sfx/") ? AUDIO : RAW, file);
  if (!existsSync(path)) throw new Error(`missing ${path}: see assets/source/REACTION-SOUNDS.md`);
  const filters = [`atrim=${from}:${to}`, "asetpts=PTS-STARTPTS", `aresample=${RATE}`];
  if (o.pitch) {
    const ratio = 2 ** (o.pitch / 12);
    filters.push(`asetrate=${Math.round(RATE * ratio)}`, `aresample=${RATE}`, `atempo=${(1 / ratio).toFixed(4)}`);
  }
  if (o.tempo) filters.push(`atempo=${o.tempo}`);
  if (o.hp) filters.push(`highpass=f=${o.hp}`);
  const run = spawnSync(
    "ffmpeg",
    ["-v", "error", "-i", path, "-af", filters.join(","), "-ac", "1", "-ar", `${RATE}`, "-f", "f32le", "-"],
    { maxBuffer: 1 << 28 },
  );
  if (run.status !== 0) throw new Error(`${file}: ${run.stderr}`);
  const x = new Float32Array(run.stdout.buffer.slice(run.stdout.byteOffset, run.stdout.byteOffset + run.stdout.length));
  const fadeIn = Math.round(0.006 * RATE);
  const fadeOut = Math.min(x.length, Math.round((o.out ?? 0.05) * RATE));
  for (let i = 0; i < fadeIn && i < x.length; i++) x[i] *= i / fadeIn;
  for (let i = 0; i < fadeOut; i++) x[x.length - 1 - i] *= i / fadeOut;
  return x;
}

/** RMS of the loudest 0.3 s, with everything under 180 Hz taken out. */
function loudness(x) {
  const window = Math.round(0.3 * RATE);
  const a = 1 - Math.exp((-2 * Math.PI * 180) / RATE);
  const squares = new Float32Array(x.length);
  let low = 0;
  let sum = 0;
  let most = 0;
  for (let i = 0; i < x.length; i++) {
    low += a * (x[i] - low);
    const v = x[i] - low;
    squares[i] = v * v;
    sum += squares[i];
    if (i >= window) sum -= squares[i - window];
    most = Math.max(most, sum / window);
  }
  return Math.sqrt(most);
}

function mix(cuts) {
  const layers = cuts.map(([file, from, to, o = {}]) => {
    const x = cut(file, from, to, o);
    return { x, gain: (0.2 / loudness(x)) * 10 ** ((o.db ?? 0) / 20), at: Math.round((o.at ?? 0) * RATE) };
  });
  const y = new Float32Array(Math.max(...layers.map((l) => l.at + l.x.length)));
  for (const l of layers) for (let i = 0; i < l.x.length; i++) y[l.at + i] += l.x[i] * l.gain;

  // A limiter that looks 2 ms ahead: down fast, back up slowly.
  const gain = LEVEL / loudness(y);
  const ahead = Math.round(0.002 * RATE);
  const out = new Float32Array(y.length);
  let held = 1;
  for (let i = 0; i < y.length; i++) {
    let peak = 0;
    for (let j = i; j < Math.min(y.length, i + ahead); j += 4) peak = Math.max(peak, Math.abs(y[j] * gain));
    const want = peak > PEAK ? PEAK / peak : 1;
    held += (want - held) * (want < held ? 0.25 : 0.0006);
    out[i] = Math.max(-0.89, Math.min(0.89, y[i] * gain * held));
  }
  return out;
}

function wav(x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + x.length * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE((x[i] * 32767) | 0, 44 + i * 2);
  return b;
}

const keep = process.argv[2] === "--wav" ? process.argv[3] : null;
if (keep) mkdirSync(keep, { recursive: true });
for (const [name, cuts] of Object.entries(MIXES)) {
  const x = mix(cuts);
  const staged = join(keep ?? tmpdir(), `${name}.wav`);
  writeFileSync(staged, wav(x));
  // Constant rate and no tags: __tests__/assets.test.ts reads the length off the size.
  execFileSync("ffmpeg", [
    "-y", "-v", "error", "-i", staged, "-map_metadata", "-1", "-id3v2_version", "0",
    "-c:a", "libmp3lame", "-b:a", "128k", join(AUDIO, "reactions", `${name}.mp3`),
  ]);
  if (!keep) rmSync(staged);
  console.log(`${name}.mp3  ms: ${Math.round((x.length / RATE) * 1000)}`);
}
