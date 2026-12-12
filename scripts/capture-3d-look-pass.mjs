#!/usr/bin/env node
/**
 * Visual QA for 3D look pass (diver, rocks, depth fog, Snell wobble).
 *
 *   LOOK_PASS_OUT=.../media/3d-look-pass/before node scripts/capture-3d-look-pass.mjs
 */
import { createServer } from "node:http";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT =
  process.env.LOOK_PASS_OUT ||
  "/cursor/stores/bc-01a2194f-db4d-711c-af90-c96c6d33605a/media/3d-look-pass/after";
const PORT = Number(process.env.LOOK_PASS_PORT || 8891);

const SHOTS = [
  // Mild pitch so OTS shows body+monofin silhouette (not pure foreshorten)
  { name: "ots-3m", depth: 3, mode: "ots", yaw: 0.55, pitch: 0.18 },
  { name: "ots-10m", depth: 10, mode: "ots", yaw: 0.5, pitch: 0.22 },
  { name: "ots-25m", depth: 25, mode: "ots", yaw: 0.45, pitch: 0.2 },
  { name: "rocks-down-12m", depth: 12, mode: "ots", yaw: 0.25, pitch: 0.95 },
  { name: "lookup-5m-up", depth: 5, mode: "lookup", lookTilt: 0, yaw: 0.04, pitch: 0.02 },
  { name: "lookup-5m-30", depth: 5, mode: "lookup", lookTilt: 30, yaw: 0.04, pitch: 0.02 },
  { name: "lookup-15m-60", depth: 15, mode: "lookup", lookTilt: 60, yaw: 0.02, pitch: 0.02 },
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
    const rel = urlPath === "/" ? "/index.html" : urlPath;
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
    page.on("pageerror", (err) => console.error("pageerror", err.message));
    await page.goto(`http://127.0.0.1:${PORT}/?quality=high`, {
      waitUntil: "networkidle",
      timeout: 90000,
    });
    await page.waitForFunction(() => window.__depth3d?.ready?.(), null, { timeout: 60000 });

    for (const shot of SHOTS) {
      await page.evaluate(
        ({ depth, mode, yaw, pitch, lookTilt }) =>
          window.__depth3d.setVisualQa({
            depth,
            mode,
            yaw,
            pitch,
            lookTilt: lookTilt ?? 0,
            hideHud: true,
          }),
        shot
      );
      await page.waitForTimeout(shot.mode === "lookup" ? 900 : 750);
      await page.evaluate(
        () =>
          new Promise((r) => {
            let n = 40;
            const tick = () => {
              n -= 1;
              if (n <= 0) r();
              else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          })
      );
      const png = path.join(OUT, `${shot.name}.png`);
      await page.screenshot({ path: png, type: "png" });
      notes.push({ ...shot, path: png });
      console.log("shot", shot.name, "→", png);
    }
    await writeFile(path.join(OUT, "shots.json"), JSON.stringify(notes, null, 2));
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
