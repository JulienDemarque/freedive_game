#!/usr/bin/env node
/**
 * Playwright capture for kick-preview.html or character-inspect.html.
 *
 * Usage:
 *   node scripts/capture-preview.mjs --page kick-preview.html --prefix iter-2 --port 8765
 *   node scripts/capture-preview.mjs --page character-inspect.html --prefix iter-2-inspect --cells front,side,rear,tq
 */
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const PAGE = flag("--page", "kick-preview.html");
const OUT = path.resolve(
  flag(
    "--out",
    "/cursor/stores/bc-01a2194f-db4d-711c-af90-c96c6d33605a/media/kick-hillclimb"
  )
);
const PREFIX = flag("--prefix", "iter-2");
const PORT = Number(flag("--port", "8765"));
const API =
  PAGE.includes("inspect") ? "__characterInspect" : "__kickPreview";

const DEFAULT_CELLS = PAGE.includes("inspect")
  ? [
      ["c-front", "front"],
      ["c-side", "side"],
      ["c-rear", "rear"],
      ["c-tq", "tq"],
    ]
  : [
      ["c-side", "side"],
      ["c-ots", "ots"],
      ["c-fin", "fin"],
      ["c-top", "top"],
      ["c-dive", "dive"],
      ["c-crest", "crest"],
    ];

const cellFilter = flag("--cells", "");
const CELLS = cellFilter
  ? DEFAULT_CELLS.filter(([, name]) => cellFilter.split(",").includes(name))
  : DEFAULT_CELLS;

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
  if (
    (await run("ffmpeg", ["-y", "-i", pngPath, "-quality", "90", webpPath])) === 0
  ) {
    return webpPath;
  }
  return pngPath;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const server = await serve();
  const chromePath =
    process.env.CHROME_PATH ||
    "/usr/bin/google-chrome-stable";
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-gpu",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });

  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") console.error("[page]", msg.text());
    });
    page.on("pageerror", (err) => console.error("[pageerror]", err.message));

    await page.goto(`http://127.0.0.1:${PORT}/${PAGE}`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForFunction(
      (api) => window[api]?.ready && document.body.dataset.ready === "1",
      API,
      { timeout: 90000 }
    );
    await page.waitForTimeout(400);

    for (const [id, name] of CELLS) {
      const dataUrl = await page.evaluate(
        async ({ api, cellId }) => {
          window[api].poseCell(cellId);
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r))
          );
          return window[api].captureCell(cellId);
        },
        { api: API, cellId: id }
      );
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
