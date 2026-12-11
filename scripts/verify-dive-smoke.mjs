#!/usr/bin/env node
/**
 * Local smoke: serve static site with CSP + trailingSlash:false semantics,
 * click Dive on / and /2d, assert dive starts (no page errors).
 *
 *   node scripts/verify-dive-smoke.mjs
 */
import { createServer } from "node:http";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.DIVE_SMOKE_PORT || 8791);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function contentType(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

function loadCsp() {
  const vercel = JSON.parse(readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const csp = vercel.headers
    .flatMap((h) => h.headers || [])
    .find((h) => h.key === "Content-Security-Policy")?.value;
  if (!csp) throw new Error("missing CSP in vercel.json");
  return csp;
}

async function serve(csp) {
  const server = createServer((req, res) => {
    const raw = decodeURIComponent((req.url || "/").split("?")[0]);
    // Mimic vercel trailingSlash:false — /2d/ → 308 → /2d
    if (raw.length > 1 && raw.endsWith("/")) {
      res.writeHead(308, { Location: raw.replace(/\/+$/, "") || "/" });
      res.end();
      return;
    }
    let rel = raw;
    if (rel === "/") rel = "/index.html";
    else if (rel === "/2d") rel = "/2d/index.html";
    const filePath = path.join(ROOT, rel);
    if (!filePath.startsWith(ROOT) || !existsSync(filePath)) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": contentType(filePath),
      "Content-Security-Policy": csp,
    });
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
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

function isBenignConsoleError(text) {
  // Browsers log a generic 404 line for missing favicon; ignore those only.
  return /Failed to load resource: the server responded with a status of 404/.test(text);
}

async function assertDiveStarts(page, url, label) {
  const errors = [];
  const onPageError = (err) => errors.push(`pageerror: ${err}`);
  const onConsole = (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (isBenignConsoleError(text)) return;
    errors.push(`console: ${text}`);
  };
  page.on("pageerror", onPageError);
  page.on("console", onConsole);

  try {
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForSelector("#start-btn");
    // Give ES module graph a beat to finish (createDiver etc.).
    await page.waitForTimeout(1500);

    const beforeDepth = await page.locator("#depth-m").innerText();
    await page.click("#start-btn");
    await page.waitForFunction(
      () =>
        document.body.classList.contains("playing") &&
        document.getElementById("hint")?.classList.contains("hidden"),
      null,
      { timeout: 8000 }
    );
    // Kick a little so depth can move on 2d/3d.
    await page.keyboard.down("Space");
    await page.waitForTimeout(900);
    await page.keyboard.up("Space");
    await page.waitForTimeout(400);

    const afterDepth = await page.locator("#depth-m").innerText();
    const playing = await page.evaluate(() => document.body.classList.contains("playing"));
    const hintHidden = await page.evaluate(() =>
      document.getElementById("hint")?.classList.contains("hidden")
    );

    if (!playing || !hintHidden) {
      throw new Error(`${label}: Dive did not start (playing=${playing}, hintHidden=${hintHidden})`);
    }
    if (errors.length) {
      throw new Error(`${label}: page errors:\n${errors.join("\n")}`);
    }
    console.log(
      `${label}: ok (depth ${beforeDepth} → ${afterDepth}, playing=${playing})`
    );
  } finally {
    page.off("pageerror", onPageError);
    page.off("console", onConsole);
  }
}

async function main() {
  const chrome = await findChrome();
  if (!chrome) {
    console.error("No Chromium found; set CHROME_PATH");
    process.exit(1);
  }
  const csp = loadCsp();
  const server = await serve(csp);
  const browser = await chromium.launch({
    executablePath: chrome,
    headless: true,
    args: ["--use-gl=swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await assertDiveStarts(page, `http://127.0.0.1:${PORT}/`, "3D /");
    await assertDiveStarts(page, `http://127.0.0.1:${PORT}/2d`, "2D /2d");
    // Also via trailing slash redirect target used by users
    await assertDiveStarts(page, `http://127.0.0.1:${PORT}/2d/`, "2D /2d/");
    console.log("verify-dive-smoke ok");
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
