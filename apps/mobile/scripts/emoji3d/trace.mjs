/**
 * The path tracer behind the reaction emojis and the avatars: serves render.html
 * and a shader to headless Chrome, and collects the pictures it posts back.
 * Needs Google Chrome.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/**
 * Run render.html once over a shader; its pictures land in `out` as
 * <dir>/<n>_<frame>.png. `query` is what render.html reads from its address.
 * Another page can stand in for it (the reward wheel has its own).
 */
export function trace(query, { shader, out, page = join(HERE, "render.html") }) {
  return new Promise((resolve, reject) => {
    let chrome;
    let failed = null;
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, "http://x");
      if (req.method === "GET") {
        if (url.pathname === "/") {
          res.setHeader("content-type", "text/html");
          return void res.end(readFileSync(page));
        }
        if (url.pathname === "/shader.glsl") {
          res.setHeader("content-type", "text/plain");
          return void res.end(shader);
        }
        return void res.writeHead(404).end();
      }
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks);
        res.end();
        if (url.pathname === "/save") {
          const [dir, file] = url.searchParams.get("f").split("/");
          mkdirSync(join(out, basename(dir)), { recursive: true });
          writeFileSync(join(out, basename(dir), basename(file)), body);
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
          `--user-data-dir=${join(out, "profile")}`,
          `http://127.0.0.1:${server.address().port}/?${new URLSearchParams(query)}`,
        ],
        { stdio: "ignore" },
      );
      chrome.on("error", reject);
    });
  });
}
