#!/usr/bin/env node
/**
 * Fail CI when a story id in docs/USER_STORIES.md is not referenced by any
 * e2e test file under tests/e2e/.
 *
 *   node scripts/check-user-stories.mjs
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STORIES = path.join(ROOT, "docs/USER_STORIES.md");
const E2E_DIR = path.join(ROOT, "tests/e2e");

const ID_RE = /\bUS-(?:3D|2D)-\d{2}\b/g;

function storyIdsFromDoc(md) {
  const ids = new Set();
  for (const line of md.split("\n")) {
    // Table rows: | US-3D-01 | ...
    const m = line.match(/^\|\s*(US-(?:3D|2D)-\d{2})\s*\|/);
    if (m) ids.add(m[1]);
  }
  return ids;
}

function collectE2eText() {
  const files = readdirSync(E2E_DIR).filter((f) => f.endsWith(".mjs") || f.endsWith(".js"));
  return files
    .map((f) => {
      const rel = path.join("tests/e2e", f);
      return { rel, text: readFileSync(path.join(E2E_DIR, f), "utf8") };
    });
}

const doc = readFileSync(STORIES, "utf8");
const stories = storyIdsFromDoc(doc);
if (stories.size === 0) {
  console.error("No US-* story ids found in docs/USER_STORIES.md tables");
  process.exit(1);
}

const e2eFiles = collectE2eText();
const missing = [];
for (const id of [...stories].sort()) {
  const hits = e2eFiles.filter((f) => f.text.includes(id));
  if (!hits.length) missing.push(id);
}

if (missing.length) {
  console.error(
    "User-story mapping check failed — these ids have no e2e reference:\n" +
      missing.map((id) => `  - ${id}`).join("\n")
  );
  console.error(
    "\nAdd or update tests under tests/e2e/ that mention each id (see docs/USER_STORIES.md)."
  );
  process.exit(1);
}

// Also flag orphan ids in tests that are not in the doc (warning → hard fail for hygiene)
const orphans = new Set();
for (const f of e2eFiles) {
  for (const m of f.text.matchAll(ID_RE)) {
    if (!stories.has(m[0])) orphans.add(`${m[0]} (${f.rel})`);
  }
}
if (orphans.size) {
  console.error(
    "User-story mapping check failed — e2e references unknown story ids:\n" +
      [...orphans].sort().map((x) => `  - ${x}`).join("\n")
  );
  process.exit(1);
}

console.log(
  `User-story mapping ok — ${stories.size} stories covered across ${e2eFiles.length} e2e file(s).`
);
