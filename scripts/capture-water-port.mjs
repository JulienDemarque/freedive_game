#!/usr/bin/env node
/**
 * Visual QA captures for Ultra-Water atmosphere port — real game camera + diver.
 *
 *   node scripts/capture-water-port.mjs
 *   WATER_PORT_OUT=.../media/water-port-3 WATER_PORT_SHOTS=snell3 node scripts/capture-water-port.mjs
 *
 * Overwrites webp under the Project store media folder.
 */
import { createServer } from "node:http";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, writeFile, unlink } from "node:fs/promises";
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

/** Full set: OTS + look-ups. */
const FULL_SHOTS = [
  { name: "surface-0m-ots", depth: 2.5, mode: "ots", yaw: 0.45, pitch: 0.22 },
  { name: "shallow-5m-ots", depth: 5, mode: "ots", yaw: 0.5, pitch: 0.28 },
  { name: "mid-15m-ots", depth: 15, mode: "ots", yaw: 0.4, pitch: 0.3 },
  { name: "deep-30m-ots", depth: 30, mode: "ots", yaw: 0.35, pitch: 0.28 },
  { name: "lookup-5m", depth: 5, mode: "lookup", yaw: 0.1, pitch: 0.05 },
  { name: "lookup-8m", depth: 8, mode: "lookup", yaw: 0.08, pitch: 0.05 },
  { name: "lookup-15m", depth: 15, mode: "lookup", yaw: 0.06, pitch: 0.05 },
];

/** Polish pass (water-port-2): three look-up depths. */
const LOOKUP_SHOTS = [
  { name: "lookup-5m", depth: 5, mode: "lookup", yaw: 0.05, pitch: 0.02, lookTilt: 0 },
  { name: "lookup-8m", depth: 8, mode: "lookup", yaw: 0.04, pitch: 0.02, lookTilt: 0 },
  { name: "lookup-15m", depth: 15, mode: "lookup", yaw: 0.03, pitch: 0.02, lookTilt: 0 },
];

/**
 * Physically based Snell QA (water-port-3):
 * straight up + 30/60° off, shallow/deep, high + low tier.
 */
const SNELL3_SHOTS = [
  { name: "lookup-5m-up", depth: 5, mode: "lookup", lookTilt: 0, yaw: 0.04, pitch: 0.02, quality: "high" },
  { name: "lookup-5m-30", depth: 5, mode: "lookup", lookTilt: 30, yaw: 0.04, pitch: 0.02, quality: "high" },
  { name: "lookup-5m-60", depth: 5, mode: "lookup", lookTilt: 60, yaw: 0.04, pitch: 0.02, quality: "high" },
  { name: "lookup-8m-up", depth: 8, mode: "lookup", lookTilt: 0, yaw: 0.03, pitch: 0.02, quality: "high" },
  { name: "lookup-8m-30", depth: 8, mode: "lookup", lookTilt: 30, yaw: 0.03, pitch: 0.02, quality: "high" },
  { name: "lookup-15m-up", depth: 15, mode: "lookup", lookTilt: 0, yaw: 0.02, pitch: 0.02, quality: "high" },
  { name: "lookup-15m-30", depth: 15, mode: "lookup", lookTilt: 30, yaw: 0.02, pitch: 0.02, quality: "high" },
  { name: "lookup-15m-60", depth: 15, mode: "lookup", lookTilt: 60, yaw: 0.02, pitch: 0.02, quality: "high" },
  { name: "lookup-8m-up-low", depth: 8, mode: "lookup", lookTilt: 0, yaw: 0.03, pitch: 0.02, quality: "low" },
  { name: "lookup-5m-30-low", depth: 5, mode: "lookup", lookTilt: 30, yaw: 0.04, pitch: 0.02, quality: "low" },
];

function pickShots() {
  const flag = process.env.WATER_PORT_SHOTS || "";
  if (flag === "snell3" || OUT.includes("water-port-3")) return SNELL3_SHOTS;
  if (flag === "lookup" || OUT.includes("water-port-2")) return LOOKUP_SHOTS;
  return FULL_SHOTS;
}

const SHOTS = pickShots();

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

function run(cmd, argv) {
  return new Promise((resolve) => {
    const child = spawn(cmd, argv, { stdio: "ignore" });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function pngToWebp(pngPath, webpPath) {
  if ((await run("ffmpeg", ["-y", "-i", pngPath, "-quality", "90", webpPath])) === 0) {
    try {
      await unlink(pngPath);
    } catch {
      /* keep png if unlink fails */
    }
    return webpPath;
  }
  return pngPath;
}

async function bootPage(browser, quality) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("pageerror", (err) => console.error("pageerror", err.message));
  await page.goto(`http://127.0.0.1:${PORT}/?quality=${quality}`, {
    waitUntil: "networkidle",
    timeout: 90000,
  });
  await page.waitForFunction(() => window.__depth3d && window.__depth3d.ready(), null, {
    timeout: 60000,
  });
  return page;
}

async function captureShot(page, shot, notes) {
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
  await page.waitForTimeout(shot.mode === "ots" ? 700 : 750);
  await page.evaluate(
    () =>
      new Promise((r) => {
        let n = 36;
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
  const finalPath = await pngToWebp(png, path.join(OUT, `${shot.name}.webp`));
  notes.push({ shot: shot.name, path: finalPath, ...shot });
  console.log("shot", shot.name, "→", finalPath);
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
    // Group shots by quality so we only reboot when the tier changes
    const byQuality = new Map();
    for (const shot of SHOTS) {
      const q = shot.quality || "high";
      if (!byQuality.has(q)) byQuality.set(q, []);
      byQuality.get(q).push(shot);
    }

    for (const [quality, shots] of byQuality) {
      const page = await bootPage(browser, quality);
      try {
        await page.evaluate(() =>
          window.__depth3d.setVisualQa({ depth: 5, mode: "ots", hideHud: true })
        );
        await page.waitForTimeout(500);
        const t0 = await page.evaluate(async () => {
          const n = 40;
          let sum = 0;
          for (let i = 0; i < n; i++) {
            const a = performance.now();
            await new Promise((r) => requestAnimationFrame(r));
            sum += performance.now() - a;
          }
          return sum / n;
        });
        notes.push({ quality, depth: 5, mode: "ots", avgRafMs: t0 });

        for (const shot of shots) {
          await captureShot(page, shot, notes);
        }
      } finally {
        await page.close();
      }
    }

    // Frame-cost via water-inspect
    const costPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    for (const quality of ["low", "high"]) {
      await costPage.goto(`http://127.0.0.1:${PORT}/water-inspect.html?quality=${quality}`, {
        waitUntil: "networkidle",
        timeout: 60000,
      });
      await costPage.waitForFunction(() => window.__waterInspect?.ready(), null, {
        timeout: 20000,
      });
      await costPage.evaluate(() => window.__waterInspect.setPose({ depth: 5, look: "up" }));
      await costPage.waitForTimeout(400);
      const ms = await costPage.evaluate(() => window.__waterInspect.measureFrameMs(40));
      const meta = await costPage.evaluate(() => window.__waterInspect.getMeta());
      notes.push({
        quality,
        depth: 5,
        look: "up",
        avgFrameMs: ms,
        relativeCost: meta.relativeCost,
      });
      console.log(`frame-cost ${quality}`, ms.toFixed(2), "ms; relative", meta.relativeCost);
    }
    await costPage.close();

    await writeFile(path.join(OUT, "frame-cost.json"), JSON.stringify(notes, null, 2));
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
