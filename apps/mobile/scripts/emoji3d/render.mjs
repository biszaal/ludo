/**
 * Draws the reaction emojis: our own 3D models (shader.glsl, one `#if ID==n`
 * block each), path-traced in headless Chrome, then packed into the two files the
 * app uses per emoji.
 *
 *   node scripts/emoji3d/render.mjs            all 18 (a few minutes on an M-series Mac)
 *   node scripts/emoji3d/render.mjs worried    just these
 *
 * Out: assets/images/emoji/<id>.webp        one 192px still, for the strip
 *      assets/images/emoji/<id>-move.webp   30 frames of 192px, 6 across and 5 down
 *
 * The frame count and the grid are mirrored in src/lib/emojiFrames.ts. Needs
 * Google Chrome, ffmpeg and cwebp.
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "..", "assets", "images", "emoji");
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FRAMES = 30;

/**
 * n: the model's number in the shader. pose: the point in the loop (0..1) that
 * reads best as a still. rays: samples per pixel; dark glass, gold and gloss
 * need more before the grain goes.
 */
const EMOJIS = {
  laugh: { n: 0, pose: 0.12 },
  cry: { n: 1, pose: 0.02 },
  tease: { n: 2, pose: 0.2 },
  angry: { n: 3, pose: 0.05, rays: 200 },
  shock: { n: 4, pose: 0.55 },
  cheer: { n: 5, pose: 0.12 },
  thumbs: { n: 6, pose: 0.3 },
  gg: { n: 7, pose: 0.1, rays: 480 },
  worried: { n: 8, pose: 0.3 },
  please: { n: 9, pose: 0.25 },
  cool: { n: 10, pose: 0, rays: 480 },
  sleepy: { n: 11, pose: 0.36 },
  love: { n: 12, pose: 0.14, rays: 360 },
  sneaky: { n: 13, pose: 0.1, rays: 360 },
  dizzy: { n: 14, pose: 0.06 },
  eyeroll: { n: 15, pose: 0.42 },
  fire: { n: 16, pose: 0.1 },
  six: { n: 17, pose: 0.85, rays: 360 },
};

const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(EMOJIS);
for (const name of names) if (!EMOJIS[name]) throw new Error(`no emoji called "${name}"`);
const tmp = mkdtempSync(join(tmpdir(), "emoji3d-"));

/** Run render.html once; its frames land in tmp as <dir>/<n>_<frame>.png. */
function trace(query) {
  return new Promise((resolve, reject) => {
    let chrome;
    let failed = null;
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, "http://x");
      if (req.method === "GET") {
        const file = url.pathname === "/" ? "render.html" : basename(url.pathname);
        try {
          const body = readFileSync(join(HERE, file));
          res.setHeader("content-type", file.endsWith("html") ? "text/html" : "text/plain");
          res.end(body);
        } catch {
          res.writeHead(404).end();
        }
        return;
      }
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks);
        res.end();
        if (url.pathname === "/save") {
          const [dir, file] = url.searchParams.get("f").split("/");
          mkdirSync(join(tmp, basename(dir)), { recursive: true });
          writeFileSync(join(tmp, basename(dir), basename(file)), body);
          return;
        }
        const line = body.toString();
        if (line.startsWith("ERR")) failed = new Error(line);
        if (line !== "DONE") return void console.log(line);
        chrome.kill();
        server.close();
        if (failed) reject(failed);
        else resolve();
      });
    });
    server.listen(0, "127.0.0.1", () => {
      chrome = spawn(
        CHROME,
        [
          "--headless=new", "--use-angle=metal", "--disable-gpu-watchdog", "--no-first-run",
          `--user-data-dir=${join(tmp, "profile")}`,
          `http://127.0.0.1:${server.address().port}/?${new URLSearchParams(query)}`,
        ],
        { stdio: "ignore" },
      );
      chrome.on("error", reject);
    });
  });
}

/** Two traced folders in, the app's two files out. */
function pack(name, movingDir, stillDir) {
  const n = String(EMOJIS[name].n).padStart(2, "0");
  const sheet = join(tmp, `${n}.png`);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-framerate", "20", "-i", join(movingDir, `${n}_%03d.png`), "-vf", "tile=6x5", "-frames:v", "1", sheet]);
  execFileSync("cwebp", ["-quiet", "-q", "72", "-alpha_q", "70", "-m", "6", sheet, "-o", join(OUT, `${name}-move.webp`)]);
  execFileSync("cwebp", ["-quiet", "-q", "84", "-m", "6", "-resize", "192", "192", join(stillDir, `${n}_000.png`), "-o", join(OUT, `${name}.webp`)]);
}

try {
  // Already-traced frames can be packed again without the wait: FRAMES_FROM=<dir>
  // holding f/ (the loops) and s/ (the stills).
  const ready = process.env.FRAMES_FROM;
  for (const name of names) {
    const { n, pose, rays = 144 } = EMOJIS[name];
    if (!ready) {
      await trace({ ids: n, n: FRAMES, s: 192, spp: rays, out: "f" });
      await trace({ ids: n, n: 1, ph: pose, s: 384, spp: 768, out: "s" });
    }
    pack(name, join(ready ?? tmp, "f"), join(ready ?? tmp, "s"));
    console.log(`${name}.webp, ${name}-move.webp`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
