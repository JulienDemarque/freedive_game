#!/usr/bin/env node
/**
 * Visual QA captures for Ultra-Water atmosphere port.
 *
 *   node scripts/capture-water-port.mjs
 *
 * Writes webp (or png) under media/water-port in the Project store.
 */
import { createServer } from "node:http";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT =
  process.env.WATER_PORT_OUT ||
  "/cursor/stores/bc-01a2194f-db4d-711c-af90-c96c6d33605a/media/water-port";
const PORT = Number(process.env.WATER_PORT_PORT || 8877);
const PAGE = "water-inspect.html";

const SHOTS = [
  { name: "surface-0m-ots", depth: 0.8, look: "ots" },
  { name: "surface-0m-up", depth: 1.2, look: "up" },
  { name: "shallow-5m-ots", depth: 5, look: "ots" },
  { name: "shallow-5m-up", depth: 5, look: "up" },
  { name: "mid-15m-ots", depth: 15, look: "ots" },
  { name: "mid-15m-up", depth: 15, look: "up" },
  { name: "deep-30m-ots", depth: 30, look: "ots" },
  { name: "deep-30m-up", depth: 30, look: "up" },
  { name: "lookup-8m", depth: 8, look: "up" },
  { name: "lookup-20m", depth: 20, look: "up" },
];

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
  ".webp": "image/webp",
  ".txt": "text/plain",
};

function contentType(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

async function serve() {
  const server = createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const rel = urlPath === "/" ? `/${PAGE}` : urlPath;
    const filePath = path.join(ROOT, rel);
    if (!filePath.startsWith(ROOT) || !existsSync(filePath)) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "Content-Type": contentType(filePath) });
    createReadStream(filePath).pipe(res);
  });
  await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  return server;
}

function run(cmd, argv) {
  return new Promise((resolve) => {
    const child = spawn(cmd, argv, { stdio: "ignore" });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function pngToWebp(pngPath, webpPath) {
  if ((await run("ffmpeg", ["-y", "-i", pngPath, "-quality", "90", webpPath])) === 0) {
    return webpPath;
  }
  return pngPath;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const server = await serve();
  const chromePath = process.env.CHROME_PATH || "/usr/bin/google-chrome-stable";
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader"],
  });

  const notes = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(`http://127.0.0.1:${PORT}/${PAGE}?quality=high`, {
      waitUntil: "networkidle",
      timeout: 60000,
    });
    await page.waitForFunction(() => window.__waterInspect?.ready(), null, {
      timeout: 20000,
    });

    // Warm + frame-cost sample at 5 m looking up
    await page.evaluate(() => window.__waterInspect.setPose({ depth: 5, look: "up" }));
    await page.waitForTimeout(400);
    const msHigh = await page.evaluate(() => window.__waterInspect.measureFrameMs(40));
    notes.push({ quality: "high", depth: 5, look: "up", avgFrameMs: msHigh });

    for (const shot of SHOTS) {
      await page.evaluate(
        ({ depth, look }) => window.__waterInspect.setPose({ depth, look }),
        shot
      );
      await page.waitForTimeout(350);
      const png = path.join(OUT, `${shot.name}.png`);
      await page.screenshot({ path: png, type: "png" });
      const finalPath = await pngToWebp(png, path.join(OUT, `${shot.name}.webp`));
      notes.push({ shot: shot.name, path: finalPath, ...shot });
      console.log("shot", shot.name, "→", finalPath);
    }

    // Low-tier cost sample
    await page.goto(`http://127.0.0.1:${PORT}/${PAGE}?quality=low`, {
      waitUntil: "networkidle",
      timeout: 60000,
    });
    await page.waitForFunction(() => window.__waterInspect?.ready(), null, {
      timeout: 20000,
    });
    await page.evaluate(() => window.__waterInspect.setPose({ depth: 5, look: "up" }));
    await page.waitForTimeout(400);
    const msLow = await page.evaluate(() => window.__waterInspect.measureFrameMs(40));
    notes.push({ quality: "low", depth: 5, look: "up", avgFrameMs: msLow });

    await writeFile(path.join(OUT, "frame-cost.json"), JSON.stringify(notes, null, 2));
    console.log("frame-cost high", msHigh.toFixed(2), "ms; low", msLow.toFixed(2), "ms");
    console.log("wrote", path.join(OUT, "frame-cost.json"));
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
