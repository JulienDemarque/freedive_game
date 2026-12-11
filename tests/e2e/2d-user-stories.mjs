#!/usr/bin/env node
/**
 * 2D user-story e2e (owns: src/2d/ + 2d/).
 * Story ids: US-2D-01 … US-2D-08 — see docs/USER_STORIES.md
 * Uses seed + freeze where available for stable frames.
 *
 *   node tests/e2e/2d-user-stories.mjs
 */
import path from "node:path";
import {
  ROOT,
  serveStatic,
  launchBrowser,
  attachErrorCollectors,
  writeManifest,
} from "./harness.mjs";

const PORT = Number(process.env.E2E_2D_PORT || 8811);
const SHOT_DIR =
  process.env.E2E_SHOT_DIR || path.join(ROOT, "snapshots/e2e/2d");
const BASE = `http://127.0.0.1:${PORT}`;
const SEED = 7;

async function waitReady(page) {
  await page.waitForFunction(
    () => window.__depth2d && typeof window.__depth2d.getState === "function",
    null,
    { timeout: 15000 }
  );
}

async function clickDive(page) {
  await page.evaluate(() => {
    if (window.__depth2d?.unfreeze) window.__depth2d.unfreeze();
  });
  await page.click("#start-btn");
  await page.waitForFunction(
    () =>
      document.body.classList.contains("playing") &&
      document.getElementById("hint")?.classList.contains("hidden"),
    null,
    { timeout: 8000 }
  );
}

async function run() {
  const server = await serveStatic({ port: PORT });
  const browser = await launchBrowser();
  const shots = [];
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const collect = attachErrorCollectors(page, { shotDir: SHOT_DIR });

    // US-2D-01 — title shows (deterministic title pose)
    await page.goto(`${BASE}/2d?e2e=1`, { waitUntil: "networkidle" });
    await waitReady(page);
    await page.evaluate((seed) => {
      window.__depth2d.setTitlePose({ seed, time: 2.5 });
    }, SEED);
    const title = await page.title();
    if (!/Depth 2D/i.test(title)) throw new Error(`US-2D-01: bad title ${title}`);
    const brand = await page.locator("#hint .brand").innerText();
    if (brand.trim() !== "Depth") throw new Error(`US-2D-01: brand=${brand}`);
    await page.waitForSelector("#start-btn");
    shots.push({ id: "US-2D-01", file: await collect.shot("US-2D-01-title") });
    console.log("US-2D-01 ok — title shows");

    // US-2D-02 — Dive starts
    await clickDive(page);
    const playing = await page.evaluate(() => document.body.classList.contains("playing"));
    if (!playing) throw new Error("US-2D-02: not playing after Dive");
    shots.push({ id: "US-2D-02", file: await collect.shot("US-2D-02-diving") });
    console.log("US-2D-02 ok — Dive starts");

    // US-2D-03 — depth increases while kicking (start mid-column, nose down)
    await page.evaluate(() => {
      window.__depth2d.setPose({ depth: 5, pitch: 0.9, playing: true });
      window.__depth2d.setInput({ thrust: 1, steerX: 0, steerY: 0 });
    });
    const depth0 = await page.evaluate(() => window.__depth2d.getState().depth);
    await page.waitForFunction(
      (start) => window.__depth2d.getState().depth > start + 0.05,
      depth0,
      { timeout: 6000 }
    );
    const depth1 = await page.evaluate(() => window.__depth2d.getState().depth);
    await page.evaluate(() => window.__depth2d.clearInput());
    if (!(depth1 > depth0 + 0.05)) {
      throw new Error(`US-2D-03: depth did not increase (${depth0} → ${depth1})`);
    }
    shots.push({ id: "US-2D-03", file: await collect.shot("US-2D-03-depth") });
    console.log(`US-2D-03 ok — depth ${depth0.toFixed(2)} → ${depth1.toFixed(2)}`);

    // US-2D-04 — breath/urge HUD updates (fills use transform: scaleX)
    await page.evaluate(() => window.__depth2d.setBreath({ o2: 0.5, co2: 0.4 }));
    await page.waitForTimeout(80);
    const breath = await page.evaluate(() => {
      const o2Fill = document.getElementById("o2-fill");
      const co2Fill = document.getElementById("co2-fill");
      return {
        o2: window.__depth2d.getState().o2,
        co2: window.__depth2d.getState().co2,
        o2Tx: o2Fill?.style.transform || "",
        co2Tx: co2Fill?.style.transform || "",
      };
    });
    if (Math.abs(breath.o2 - 0.5) > 0.05 || Math.abs(breath.co2 - 0.4) > 0.05) {
      throw new Error(`US-2D-04: breath not applied o2=${breath.o2} co2=${breath.co2}`);
    }
    const o2Scale = Number(/scaleX\(([^)]+)\)/.exec(breath.o2Tx)?.[1]);
    const co2Scale = Number(/scaleX\(([^)]+)\)/.exec(breath.co2Tx)?.[1]);
    if (!(o2Scale > 0.4 && o2Scale < 0.6) || !(co2Scale > 0.3 && co2Scale < 0.5)) {
      throw new Error(`US-2D-04: HUD fills not updated ${JSON.stringify(breath)}`);
    }
    shots.push({ id: "US-2D-04", file: await collect.shot("US-2D-04-hud") });
    console.log("US-2D-04 ok — breath/urge HUD updates");

    // US-2D-05 — steering changes pitch
    const pitch0 = await page.evaluate(() => window.__depth2d.getState().pitch);
    await page.evaluate(() => window.__depth2d.setInput({ steerY: 1, thrust: 0 }));
    await page.waitForTimeout(700);
    const pitch1 = await page.evaluate(() => window.__depth2d.getState().pitch);
    await page.evaluate(() => window.__depth2d.clearInput());
    if (!(Math.abs(pitch1 - pitch0) > 0.04)) {
      throw new Error(`US-2D-05: pitch unchanged (${pitch0} → ${pitch1})`);
    }
    shots.push({ id: "US-2D-05", file: await collect.shot("US-2D-05-steer") });
    console.log(`US-2D-05 ok — pitch ${pitch0.toFixed(3)} → ${pitch1.toFixed(3)}`);

    // US-2D-06 — surfacing recovers
    await page.evaluate(() => {
      window.__depth2d.setBreath({ o2: 0.35, co2: 0.55 });
      window.__depth2d.setPose({ depth: 0.02, pitch: -0.25, playing: true });
    });
    await page.waitForTimeout(900);
    const recovered = await page.evaluate(() => window.__depth2d.getState());
    if (!(recovered.o2 > 0.35) || !(recovered.co2 < 0.55)) {
      throw new Error(
        `US-2D-06: no recovery at surface o2=${recovered.o2} co2=${recovered.co2}`
      );
    }
    shots.push({ id: "US-2D-06", file: await collect.shot("US-2D-06-surface") });
    console.log(
      `US-2D-06 ok — recovery o2=${recovered.o2.toFixed(2)} co2=${recovered.co2.toFixed(2)}`
    );

    // US-2D-07 — blackout
    await page.evaluate(() => window.__depth2d.forceBlackout());
    await page.waitForFunction(
      () =>
        document.body.classList.contains("dead") &&
        !document.getElementById("fail")?.classList.contains("hidden"),
      null,
      { timeout: 5000 }
    );
    const failText = await page.locator("#fail .brand").innerText();
    if (!/Blackout/i.test(failText)) throw new Error(`US-2D-07: fail brand=${failText}`);
    shots.push({ id: "US-2D-07", file: await collect.shot("US-2D-07-blackout") });
    console.log("US-2D-07 ok — blackout panel");

    // US-2D-08 — retry
    await page.click("#retry-btn");
    await page.waitForFunction(
      () =>
        document.body.classList.contains("playing") &&
        document.getElementById("fail")?.classList.contains("hidden"),
      null,
      { timeout: 8000 }
    );
    const afterRetry = await page.evaluate(() => window.__depth2d.getState());
    if (!afterRetry.playing || afterRetry.dead) {
      throw new Error("US-2D-08: retry did not restart dive");
    }
    shots.push({ id: "US-2D-08", file: await collect.shot("US-2D-08-retry") });
    console.log("US-2D-08 ok — retry");

    collect.assertClean();
    writeManifest(SHOT_DIR, shots);
    console.log("2d-user-stories ok");
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
