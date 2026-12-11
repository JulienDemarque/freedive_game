/**
 * Shared Playwright harness for Depth user-story e2e.
 * Serves the static site with vercel trailingSlash:false + CSP headers.
 */
import { createServer } from "node:http";
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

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

export function contentType(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

export function loadCsp() {
  const vercel = JSON.parse(readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  return (
    vercel.headers
      ?.flatMap((h) => h.headers || [])
      ?.find((h) => h.key === "Content-Security-Policy")?.value || ""
  );
}

/** Allow only same-origin absolute paths (no scheme/host open redirects). */
function safePath(urlPath) {
  if (typeof urlPath !== "string" || !urlPath.startsWith("/") || urlPath.startsWith("//")) {
    return null;
  }
  if (urlPath.includes("\\") || urlPath.includes("\0")) return null;
  try {
    // Reject anything URL() would treat as absolute with a host.
    const u = new URL(urlPath, "http://127.0.0.1");
    if (u.origin !== "http://127.0.0.1") return null;
    return u.pathname;
  } catch {
    return null;
  }
}

export async function serveStatic({ port, csp = loadCsp() } = {}) {
  const server = createServer((req, res) => {
    let raw;
    try {
      raw = decodeURIComponent((req.url || "/").split("?")[0]);
    } catch {
      res.writeHead(400);
      res.end("bad request");
      return;
    }
    const pathname = safePath(raw);
    if (!pathname) {
      res.writeHead(400);
      res.end("bad path");
      return;
    }
    // Mimic vercel trailingSlash:false — only redirect to a validated local path.
    if (pathname.length > 1 && pathname.endsWith("/")) {
      const dest = safePath(pathname.replace(/\/+$/, "") || "/");
      if (!dest) {
        res.writeHead(400);
        res.end("bad path");
        return;
      }
      res.writeHead(308, { Location: dest });
      res.end();
      return;
    }
    let rel = pathname;
    if (rel === "/") rel = "/index.html";
    else if (rel === "/2d") rel = "/2d/index.html";
    const filePath = path.join(ROOT, rel);
    if (!filePath.startsWith(ROOT) || !existsSync(filePath)) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    const headers = { "Content-Type": contentType(filePath) };
    if (csp) headers["Content-Security-Policy"] = csp;
    res.writeHead(200, headers);
    createReadStream(filePath).pipe(res);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return server;
}

export async function findChrome() {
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
  // Playwright cache (CI install)
  const cacheRoot = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(
    process.env.HOME || "/home/ubuntu",
    ".cache/ms-playwright"
  );
  if (existsSync(cacheRoot)) {
    // Prefer newest chromium-*/chrome-linux/chrome
    try {
      const { readdirSync } = await import("node:fs");
      const dirs = readdirSync(cacheRoot)
        .filter((d) => d.startsWith("chromium-"))
        .sort()
        .reverse();
      for (const d of dirs) {
        const p = path.join(cacheRoot, d, "chrome-linux", "chrome");
        if (existsSync(p)) return p;
      }
    } catch {
      /* ignore */
    }
  }
  return null;
}

export function isBenignConsoleError(text) {
  return /Failed to load resource: the server responded with a status of 404/.test(
    text
  );
}

/**
 * @param {import('playwright-core').Page} page
 * @param {{ shotDir?: string }} [opts]
 */
export function attachErrorCollectors(page, opts = {}) {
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
  return {
    errors,
    assertClean() {
      if (errors.length) {
        throw new Error(`Page errors:\n${errors.join("\n")}`);
      }
    },
    detach() {
      page.off("pageerror", onPageError);
      page.off("console", onConsole);
    },
    async shot(name) {
      if (!opts.shotDir) return;
      mkdirSync(opts.shotDir, { recursive: true });
      const file = path.join(opts.shotDir, `${name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      return file;
    },
  };
}

export async function launchBrowser() {
  const executablePath = await findChrome();
  if (!executablePath) {
    throw new Error(
      "No Chromium found. Set CHROME_PATH or run: npx playwright install chromium"
    );
  }
  return chromium.launch({
    executablePath,
    headless: true,
    args: ["--use-gl=swiftshader", "--ignore-gpu-blocklist"],
  });
}

export function writeManifest(shotDir, rows) {
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  writeFileSync(
    path.join(shotDir, "manifest.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), shots: rows }, null, 2)
  );
}

export { ROOT };
