#!/usr/bin/env node
/**
 * Capture 2D prototype screenshots at several depths + kick phases.
 *
 *   node scripts/capture-2d.mjs --out /path/to/media/2d --prefix qa
 */
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const OUT = path.resolve(
  flag("--out", "/cursor/stores/bc-01a2194f-db4d-711c-af90-c96c6d33605a/media/2d")
);
const PREFIX = flag("--prefix", "qa");
const PORT = Number(flag("--port", "8771"));

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".webp": "image/webp",
};

function contentType(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

async function serve() {
  const server = createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    let rel = urlPath;
    if (rel === "/" || rel === "/2d" || rel === "/2d/") rel = "/2d/index.html";
    const filePath = path.join(ROOT, rel);
    if (!filePath.startsWith(ROOT) || !existsSync(filePath)) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": contentType(filePath) });
    createReadStream(filePath).pipe(res);
  });
  await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  return server;
}

const SHOTS = [
  { name: "title", setup: async (page) => { /* idle title */ } },
  {
    name: "shallow-kick",
    setup: async (page) => {
      await page.evaluate(() => {
        window.__depth2d.setPose({
          depth: 5,
          pitch: 0.55,
          phase: 1.2,
          thrust: 1,
          amp: 0.35,
        });
      });
    },
  },
  {
    name: "shallow-crest",
    setup: async (page) => {
      await page.evaluate(() => {
        // Tip crest-ish phase
        window.__depth2d.setPose({
          depth: 6,
          pitch: 0.4,
          phase: Math.PI * 0.5 + 2.513, // ~TIP_LAG aligned
          thrust: 1,
          amp: 0.4,
        });
      });
    },
  },
  {
    name: "mid-dive",
    setup: async (page) => {
      await page.evaluate(() => {
        window.__depth2d.setPose({
          depth: 25,
          pitch: 0.7,
          phase: 2.4,
          thrust: 0.7,
          amp: 0.28,
        });
      });
    },
  },
  {
    name: "mid-look-up",
    setup: async (page) => {
      await page.evaluate(() => {
        window.__depth2d.setPose({
          depth: 12,
          pitch: -0.55,
          phase: 0.8,
          thrust: 0.5,
          amp: 0.22,
        });
      });
    },
  },
  {
    name: "deep",
    setup: async (page) => {
      await page.evaluate(() => {
        window.__depth2d.setPose({
          depth: 55,
          pitch: 0.35,
          phase: 3.1,
          thrust: 0.3,
          amp: 0.12,
        });
      });
    },
  },
  {
    name: "kick-upbeat",
    setup: async (page) => {
      await page.evaluate(() => {
        window.__depth2d.setPose({
          depth: 8,
          pitch: 0.5,
          phase: Math.PI * 1.5 + 2.513,
          thrust: 1,
          amp: 0.38,
        });
      });
    },
  },
  {
    name: "close-crest",
    setup: async (page) => {
      await page.evaluate(() => {
        window.__depth2d.setPose({
          depth: 7,
          pitch: 0.45,
          phase: Math.PI * 0.5 + 2.513,
          thrust: 1,
          amp: 0.34,
          frame: "close",
          zoom: 1.28,
        });
      });
    },
  },
  {
    name: "close-upbeat",
    setup: async (page) => {
      await page.evaluate(() => {
        window.__depth2d.setPose({
          depth: 7,
          pitch: 0.45,
          phase: Math.PI * 1.5 + 2.513,
          thrust: 1,
          amp: 0.34,
          frame: "close",
          zoom: 1.28,
        });
      });
    },
  },
];

async function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
    "/ms-playwright/chromium-1200/chrome-linux/chrome",
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const server = await serve();
  const executablePath = await findChrome();
  if (!executablePath) {
    console.error("No Chromium found");
    process.exit(1);
  }

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });

  await page.goto(`http://127.0.0.1:${PORT}/2d/`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__depth2d);
  // Let a few frames settle
  await page.waitForTimeout(400);

  const manifest = [];
  for (const shot of SHOTS) {
    await shot.setup(page);
    await page.waitForTimeout(180);
    const file = `${PREFIX}-${shot.name}.png`;
    const dest = path.join(OUT, file);
    await page.screenshot({ path: dest, type: "png" });
    manifest.push({ name: shot.name, file: dest });
    console.log("wrote", dest);
  }

  await writeFile(
    path.join(OUT, `${PREFIX}-manifest.json`),
    JSON.stringify(manifest, null, 2)
  );

  await browser.close();
  server.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
