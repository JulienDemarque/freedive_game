#!/usr/bin/env node
/**
 * Fail if vercel.json CSP script-src hash does not match the inline
 * <script type="importmap"> bodies in shipped HTML (Safari needs inline maps).
 *
 * Stale hashes block the import map → `import "three"` fails → Dive never binds.
 *
 *   node scripts/check-csp-importmap.mjs
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const HTML_FILES = [
  "index.html",
  "character-inspect.html",
  "kick-preview.html",
  "feet-preview.html",
  "pose-preview.html",
  "water-inspect.html",
];

function importMapBody(html) {
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  if (!m) return null;
  return m[1];
}

function sha256(body) {
  return `sha256-${createHash("sha256").update(body).digest("base64")}`;
}

function cspHashes(vercelJson) {
  const csp = vercelJson?.headers
    ?.flatMap((h) => h.headers || [])
    ?.find((h) => h.key === "Content-Security-Policy")?.value;
  if (!csp) throw new Error("vercel.json missing Content-Security-Policy header");
  const scriptSrc = csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith("script-src "));
  if (!scriptSrc) throw new Error("CSP missing script-src directive");
  return [...scriptSrc.matchAll(/'sha256-[^']+'/g)].map((m) => m[0].slice(1, -1));
}

const vercel = JSON.parse(readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
const allowed = new Set(cspHashes(vercel));
const errors = [];

for (const rel of HTML_FILES) {
  const html = readFileSync(path.join(ROOT, rel), "utf8");
  const body = importMapBody(html);
  if (body == null) {
    errors.push(`${rel}: no <script type="importmap"> found`);
    continue;
  }
  const hash = sha256(body);
  if (!allowed.has(hash)) {
    errors.push(
      `${rel}: import map hash ${hash} is not listed in vercel.json CSP script-src (have: ${[...allowed].join(", ") || "(none)"})`
    );
  }
}

if (errors.length) {
  console.error("CSP import map check failed:\n" + errors.map((e) => `  - ${e}`).join("\n"));
  console.error(
    "\nUpdate the sha256-… token in vercel.json to match the current inline import map, or add it alongside existing hashes."
  );
  process.exit(1);
}

console.log(`CSP import map ok — ${HTML_FILES.length} HTML file(s) match script-src hashes.`);
