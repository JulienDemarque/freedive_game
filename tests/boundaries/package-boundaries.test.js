/**
 * Package boundary guard (node --test).
 *
 * Fails when a src package imports another package's internals, or imports
 * a forbidden dependency direction. See OWNERSHIP.md and each AGENTS.md.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = path.join(ROOT, "src");

/** Packages that participate in the boundary graph (present or reserved). */
const PACKAGES = ["sim", "platform", "core", "character", "atmosphere", "2d"];

/**
 * Allowed edges: importer → Set of packages it may depend on.
 * Missing edge = forbidden. Own package is always allowed.
 * `core` is the transitional stand-in for sim+platform.
 */
const ALLOWED = {
  sim: new Set(),
  platform: new Set(["sim"]),
  core: new Set(["sim"]),
  character: new Set(["sim"]),
  atmosphere: new Set(["sim"]),
  // 2d may use sim; until phase 4 also transitional core + character kick-math via allowlist below
  "2d": new Set(["sim", "core", "character", "atmosphere"]),
};

/**
 * Cross-package deep imports that are explicitly allowed (pure helpers / transitional).
 * Values are path suffixes under src/, posix-style.
 */
const DEEP_ALLOWLIST = new Set([
  // 2d may peek at pure atmosphere helpers (architecture §4)
  "atmosphere/flora-math.js",
  "atmosphere/water-surface-math.js",
  "atmosphere/helpers.js",
  // transitional until kick-math moves to sim
  "character/kick-math.js",
  // transitional until buoyancy/breath/constants move to sim
  "core/buoyancy.js",
  "core/breath.js",
  "core/constants.js",
  "core/math.js",
  "core/physics.js",
]);

const IMPORT_RE =
  /(?:import\s+(?:[^"'()]+?\s+from\s+)?|export\s+[^"'()]*?\s+from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g;

function listJsFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listJsFiles(full));
    else if (ent.isFile() && ent.name.endsWith(".js")) out.push(full);
  }
  return out;
}

function packageOf(absFile) {
  const rel = path.relative(SRC, absFile).split(path.sep);
  if (rel[0] === ".." || path.isAbsolute(rel[0])) return null;
  return PACKAGES.includes(rel[0]) ? rel[0] : null;
}

function resolveImport(fromFile, spec) {
  if (!spec.startsWith(".")) return { kind: "external", spec };
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [base, `${base}.js`, path.join(base, "index.js")];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return { kind: "file", file: c };
    }
  }
  // Unresolved relative — still classify by path shape under src/
  const relGuess = path.relative(SRC, base).split(path.sep);
  if (!relGuess[0].startsWith("..") && PACKAGES.includes(relGuess[0])) {
    return {
      kind: "missing",
      package: relGuess[0],
      relPosix: relGuess.join("/").replace(/\\/g, "/"),
    };
  }
  return { kind: "unresolved", spec };
}

function isBarrel(absFile, pkg) {
  return path.resolve(absFile) === path.resolve(SRC, pkg, "index.js");
}

function collectImports(file) {
  const text = fs.readFileSync(file, "utf8");
  const specs = [];
  for (const m of text.matchAll(IMPORT_RE)) specs.push(m[1]);
  return specs;
}

function analyze() {
  const violations = [];
  for (const pkg of PACKAGES) {
    const pkgDir = path.join(SRC, pkg);
    if (!fs.existsSync(pkgDir)) continue;
    for (const file of listJsFiles(pkgDir)) {
      const fromPkg = packageOf(file);
      if (!fromPkg) continue;
      for (const spec of collectImports(file)) {
        const resolved = resolveImport(file, spec);
        if (resolved.kind === "external") continue;

        let toPkg = null;
        let toFile = null;
        let relPosix = null;

        if (resolved.kind === "file") {
          toFile = resolved.file;
          toPkg = packageOf(toFile);
          if (toPkg) {
            relPosix = path.relative(SRC, toFile).split(path.sep).join("/");
          }
        } else if (resolved.kind === "missing") {
          toPkg = resolved.package;
          relPosix = resolved.relPosix.endsWith(".js")
            ? resolved.relPosix
            : `${resolved.relPosix}.js`;
        } else {
          continue;
        }

        if (!toPkg || toPkg === fromPkg) continue;

        const allowed = ALLOWED[fromPkg] || new Set();
        if (!allowed.has(toPkg)) {
          violations.push({
            type: "forbidden-direction",
            from: path.relative(ROOT, file).split(path.sep).join("/"),
            import: spec,
            fromPkg,
            toPkg,
            message:
              `Forbidden dependency: ${fromPkg} must not import ${toPkg} ` +
              `(${path.relative(ROOT, file)} → "${spec}"). ` +
              `Allowed for ${fromPkg}: [${[...allowed].sort().join(", ") || "(none)"}]. ` +
              `See OWNERSHIP.md / src/${fromPkg}/AGENTS.md.`,
          });
          continue;
        }

        // Direction OK — still require barrel unless deep-allowlisted
        const deepOk = relPosix && DEEP_ALLOWLIST.has(relPosix);
        const barrelOk = toFile ? isBarrel(toFile, toPkg) : relPosix === `${toPkg}/index.js`;
        if (!barrelOk && !deepOk) {
          violations.push({
            type: "foreign-internals",
            from: path.relative(ROOT, file).split(path.sep).join("/"),
            import: spec,
            fromPkg,
            toPkg,
            target: relPosix,
            message:
              `Foreign internals: ${fromPkg} imported ${toPkg} private module ` +
              `"${spec}" (resolved ${relPosix || "?"}). ` +
              `Use src/${toPkg}/index.js barrel, or add a documented pure-helper allowlist entry. ` +
              `See OWNERSHIP.md.`,
          });
        }
      }
    }
  }
  return violations;
}

test("src packages respect dependency direction and barrels", () => {
  const violations = analyze();
  if (violations.length) {
    const detail = violations.map((v) => ` - ${v.message}`).join("\n");
    assert.fail(`${violations.length} package boundary violation(s):\n${detail}`);
  }
});

test("boundary allowlist only references known packages", () => {
  for (const [from, tos] of Object.entries(ALLOWED)) {
    assert.ok(PACKAGES.includes(from), `unknown importer ${from}`);
    for (const to of tos) assert.ok(PACKAGES.includes(to), `unknown allow ${from}→${to}`);
  }
  for (const rel of DEEP_ALLOWLIST) {
    const pkg = rel.split("/")[0];
    assert.ok(PACKAGES.includes(pkg), `allowlist path not under a package: ${rel}`);
  }
});
