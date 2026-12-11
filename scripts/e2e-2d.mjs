#!/usr/bin/env node
/**
 * Phone-viewport Playwright e2e snapshots for /2d/.
 *
 *   npm run e2e:2d
 *
 * Deterministic: freezes sim clock + reseeds world (seed=7, time=2.5)
 * via window.__depth2d.freeze(). Writes PNG + manifest to snapshots/2d/.
 *
 * Shot set:
 *   - 8 full-body frames (head→fin with margin): title, surface, shallow-kick,
 *     mid-dive, deep, look-up, kick-crest, kick-upbeat
 *   - 2 close-ups for kick detail: close-crest, close-upbeat
 *
 * Requires a system Chromium (same as scripts/capture-2d.mjs).
 * Kept local — not wired into CI (browser install / flake risk).
 */
import { createServer } from "node:http";
import { mkdir, writeFile, copyFile, readdir, unlink } from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(ROOT, "snapshots/2d");
const MEDIA_COPY = path.resolve(
  "/cursor/stores/bc-01a2194f-db4d-711c-af90-c96c6d33605a/media/2d-e2e"
);
const PORT = Number(process.env.E2E_2D_PORT || 8782);
const SEED = 7;
const TIME = 2.5;
/** Tip lag from kick-math (~lagFromStation(1.0)). */
const TIP_LAG = 2.5132741228718345;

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
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, "127.0.0.1", resolve);
  });
  return server;
}

async function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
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

/** Shared kick phases for crest / upbeat pairs. */
const CREST_PHASE = Math.PI * 0.5 + TIP_LAG;
const UPBEAT_PHASE = Math.PI * 1.5 + TIP_LAG;

/**
 * Full-body zooms stay near 1.0 so head→fin fits with margin.
 * Close-ups use ~1.85 for kick-detail only.
 */
/** @type {{ name: string, setup: (page: import('playwright-core').Page) => Promise<void> }[]} */
const SHOTS = [
  {
    name: "title",
    setup: async (page) => {
      await page.evaluate(
        ({ seed, time }) => {
          window.__depth2d.setTitlePose({ seed, time });
        },
        { seed: SEED, time: TIME }
      );
    },
  },
  {
    name: "surface",
    setup: async (page) => {
      await page.evaluate(
        ({ seed, time }) => {
          window.__depth2d.freeze({ seed, time });
          window.__depth2d.setPose({
            depth: 1.2,
            pitch: 0.28,
            phase: 0.9,
            thrust: 0.2,
            amp: 0.08,
            frame: "full",
            zoom: 1.0,
          });
        },
        { seed: SEED, time: TIME }
      );
    },
  },
  {
    name: "shallow-kick",
    setup: async (page) => {
      await page.evaluate(
        ({ seed, time }) => {
          window.__depth2d.freeze({ seed, time });
          window.__depth2d.setPose({
            depth: 5,
            pitch: 0.72,
            phase: 1.2,
            thrust: 1,
            amp: 0.22,
            frame: "full",
            zoom: 1.0,
          });
        },
        { seed: SEED, time: TIME }
      );
    },
  },
  {
    name: "mid-dive",
    setup: async (page) => {
      await page.evaluate(
        ({ seed, time }) => {
          window.__depth2d.freeze({ seed, time });
          window.__depth2d.setPose({
            depth: 25,
            pitch: 0.75,
            phase: 2.4,
            thrust: 0.7,
            amp: 0.2,
            frame: "full",
            zoom: 1.0,
          });
        },
        { seed: SEED, time: TIME }
      );
    },
  },
  {
    name: "deep",
    setup: async (page) => {
      await page.evaluate(
        ({ seed, time }) => {
          window.__depth2d.freeze({ seed, time });
          window.__depth2d.setPose({
            depth: 55,
            pitch: 0.7,
            phase: 3.1,
            thrust: 0.3,
            amp: 0.1,
            frame: "full",
            zoom: 1.0,
          });
        },
        { seed: SEED, time: TIME }
      );
    },
  },
  {
    name: "look-up",
    setup: async (page) => {
      await page.evaluate(
        ({ seed, time }) => {
          window.__depth2d.freeze({ seed, time });
          window.__depth2d.setPose({
            depth: 10,
            pitch: -0.55,
            phase: 0.8,
            thrust: 0.45,
            amp: 0.14,
            frame: "full",
            zoom: 1.0,
          });
        },
        { seed: SEED, time: TIME }
      );
    },
  },
  {
    name: "kick-crest",
    setup: async (page) => {
      await page.evaluate(
        ({ seed, time, phase }) => {
          window.__depth2d.freeze({ seed, time });
          window.__depth2d.setPose({
            depth: 7,
            pitch: 0.7,
            phase,
            thrust: 1,
            amp: 0.24,
            frame: "full",
            zoom: 1.0,
          });
        },
        { seed: SEED, time: TIME, phase: CREST_PHASE }
      );
    },
  },
  {
    name: "kick-upbeat",
    setup: async (page) => {
      await page.evaluate(
        ({ seed, time, phase }) => {
          window.__depth2d.freeze({ seed, time });
          window.__depth2d.setPose({
            depth: 7,
            pitch: 0.7,
            phase,
            thrust: 1,
            amp: 0.24,
            frame: "full",
            zoom: 1.0,
          });
        },
        { seed: SEED, time: TIME, phase: UPBEAT_PHASE }
      );
    },
  },
  {
    name: "close-crest",
    setup: async (page) => {
      await page.evaluate(
        ({ seed, time, phase }) => {
          window.__depth2d.freeze({ seed, time });
          window.__depth2d.setPose({
            depth: 7,
            pitch: 0.45,
            phase,
            thrust: 1,
            amp: 0.34,
            frame: "close",
            zoom: 1.28,
          });
        },
        { seed: SEED, time: TIME, phase: CREST_PHASE }
      );
    },
  },
  {
    name: "close-upbeat",
    setup: async (page) => {
      await page.evaluate(
        ({ seed, time, phase }) => {
          window.__depth2d.freeze({ seed, time });
          window.__depth2d.setPose({
            depth: 7,
            pitch: 0.45,
            phase,
            thrust: 1,
            amp: 0.34,
            frame: "close",
            zoom: 1.28,
          });
        },
        { seed: SEED, time: TIME, phase: UPBEAT_PHASE }
      );
    },
  },
];

async function settle(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      })
  );
}

async function clearPngDir(dir) {
  if (!existsSync(dir)) return;
  const files = await readdir(dir);
  for (const f of files) {
    if (f.endsWith(".png")) await unlink(path.join(dir, f));
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const copyMedia = process.env.E2E_2D_SKIP_MEDIA_COPY !== "1";
  if (copyMedia) await mkdir(MEDIA_COPY, { recursive: true });
  // Drop stale PNGs so renamed/removed shots don't linger in media/
  await clearPngDir(OUT);
  if (copyMedia) await clearPngDir(MEDIA_COPY);

  const executablePath = await findChrome();
  if (!executablePath) {
    console.error(
      "e2e:2d — no Chromium found. Set CHROME_PATH or install chromium."
    );
    process.exit(1);
  }

  const server = await serve();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"],
  });

  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: "dark",
    reducedMotion: "reduce",
  });

  await page.goto(`http://127.0.0.1:${PORT}/2d/?e2e=1`, {
    waitUntil: "networkidle",
  });
  await page.waitForFunction(
    () =>
      window.__depth2d &&
      typeof window.__depth2d.freeze === "function" &&
      window.__depth2d.ready?.() === true,
    null,
    { timeout: 20000 }
  );
  await settle(page);

  const manifest = {
    seed: SEED,
    time: TIME,
    viewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    framing: {
      fullBody: [
        "title",
        "surface",
        "shallow-kick",
        "mid-dive",
        "deep",
        "look-up",
        "kick-crest",
        "kick-upbeat",
      ],
      closeUps: ["close-crest", "close-upbeat"],
    },
    shots: [],
  };

  for (const shot of SHOTS) {
    await shot.setup(page);
    await settle(page);
    const file = `${shot.name}.png`;
    const dest = path.join(OUT, file);
    await page.screenshot({ path: dest, type: "png" });
    if (copyMedia) {
      await copyFile(dest, path.join(MEDIA_COPY, file));
    }
    manifest.shots.push({ name: shot.name, file });
    console.log("wrote", dest);
  }

  const manifestPath = path.join(OUT, "manifest.json");
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  if (copyMedia) {
    await copyFile(manifestPath, path.join(MEDIA_COPY, "manifest.json"));
  }

  await browser.close();
  server.close();
  console.log(`e2e:2d ok — ${SHOTS.length} snapshots in ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
