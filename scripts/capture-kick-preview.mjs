#!/usr/bin/env node
/**
 * Headless capture of kick-preview.html multi-angle stills + full grid.
 *
 * Usage:
 *   node scripts/capture-kick-preview.mjs [--out DIR] [--prefix NAME] [--port N]
 */
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import puppeteer from "puppeteer-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const OUT = path.resolve(
  flag(
    "--out",
    "/cursor/stores/bc-01a2194f-db4d-711c-af90-c96c6d33605a/media/kick-hillclimb"
  )
);
const PREFIX = flag("--prefix", "iter-1");
const PORT = Number(flag("--port", "8765"));

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

function contentType(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

async function serve() {
  const server = createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const rel = urlPath === "/" ? "/kick-preview.html" : urlPath;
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
  if ((await run("cwebp", ["-q", "90", pngPath, "-o", webpPath])) === 0) {
    return webpPath;
  }
  if (
    (await run("ffmpeg", ["-y", "-i", pngPath, "-quality", "90", webpPath])) === 0
  ) {
    return webpPath;
  }
  // Last resort: keep png alongside requested name for the Read tool.
  const fallback = webpPath.replace(/\.webp$/, ".png");
  if (fallback !== pngPath) await writeFile(fallback, await readFile(pngPath));
  return fallback;
}

const CELLS = [
  ["c-side", "side"],
  ["c-ots", "ots"],
  ["c-fin", "fin"],
  ["c-top", "top"],
  ["c-dive", "dive"],
  ["c-crest", "crest"],
];

async function main() {
  await mkdir(OUT, { recursive: true });
  const server = await serve();
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome-stable",
    headless: "new",
    args: [
      "--no-sandbox",
      "--disable-gpu",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--window-size=1440,960",
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 960, deviceScaleFactor: 1 });
    page.on("console", (msg) => console.error("[page]", msg.type(), msg.text()));
    page.on("pageerror", (err) => console.error("[pageerror]", err.message));
    await page.goto(`http://127.0.0.1:${PORT}/kick-preview.html`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForFunction(
      () => window.__kickPreview && window.__kickPreview.ready && document.body.dataset.ready === "1",
      { timeout: 90000 }
    );
    // Let a few animation frames settle matrices / GLB.
    await page.evaluate(
      () =>
        new Promise((r) => {
          let n = 0;
          function tick() {
            n += 1;
            if (n > 12) r();
            else requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        })
    );

    for (const [id, name] of CELLS) {
      const dataUrl = await page.evaluate(async (cellId) => {
        window.__kickPreview.poseCell(cellId);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return window.__kickPreview.captureCell(cellId);
      }, id);
      if (!dataUrl) throw new Error(`no capture for ${id}`);
      const b64 = dataUrl.replace(/^data:image\/png;base64,/, "");
      const pngPath = path.join(OUT, `${PREFIX}-${name}.png`);
      const webpPath = path.join(OUT, `${PREFIX}-${name}.webp`);
      await writeFile(pngPath, Buffer.from(b64, "base64"));
      await pngToWebp(pngPath, webpPath);
      console.log("wrote", webpPath);
    }

    const gridPathPng = path.join(OUT, `${PREFIX}-grid.png`);
    const gridPathWebp = path.join(OUT, `${PREFIX}-grid.webp`);
    await page.screenshot({ path: gridPathPng, type: "png" });
    await pngToWebp(gridPathPng, gridPathWebp);
    console.log("wrote", gridPathWebp);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
