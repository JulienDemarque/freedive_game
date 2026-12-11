#!/usr/bin/env node
/**
 * 3D user-story e2e (owns: bootstrap / game.js path).
 * Story ids: US-3D-01 … US-3D-08 — see docs/USER_STORIES.md
 *
 *   node tests/e2e/3d-user-stories.mjs
 */
import path from "node:path";
import {
  ROOT,
  serveStatic,
  launchBrowser,
  attachErrorCollectors,
  writeManifest,
} from "./harness.mjs";

const PORT = Number(process.env.E2E_3D_PORT || 8810);
const SHOT_DIR =
  process.env.E2E_SHOT_DIR || path.join(ROOT, "snapshots/e2e/3d");
const BASE = `http://127.0.0.1:${PORT}`;

async function waitReady(page) {
  await page.waitForFunction(
    () => window.__depth3d && window.__depth3d.ready(),
    null,
    { timeout: 30000 }
  );
}

async function clickDive(page) {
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
      viewport: { width: 1280, height: 720 },
    });
    const collect = attachErrorCollectors(page, { shotDir: SHOT_DIR });

    // US-3D-01 — title shows
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await waitReady(page);
    const title = await page.title();
    if (!/Depth/i.test(title)) throw new Error(`US-3D-01: bad title ${title}`);
    const brand = await page.locator("#hint .brand").innerText();
    if (brand.trim() !== "Depth") throw new Error(`US-3D-01: brand=${brand}`);
    await page.waitForSelector("#start-btn:not([disabled])");
    shots.push({ id: "US-3D-01", file: await collect.shot("US-3D-01-title") });
    console.log("US-3D-01 ok — title shows");

    // US-3D-02 — Dive starts
    await clickDive(page);
    const playing = await page.evaluate(() => document.body.classList.contains("playing"));
    if (!playing) throw new Error("US-3D-02: not playing after Dive");
    shots.push({ id: "US-3D-02", file: await collect.shot("US-3D-02-diving") });
    console.log("US-3D-02 ok — Dive starts");

    // US-3D-03 — depth increases while kicking (start mid-column, nose down)
    await page.evaluate(() => {
      window.__depth3d.setPose({ depth: 5, pitch: 0.9, zeroVelocity: true });
      window.__depth3d.setInput({ thrust: 1, steerX: 0, steerY: 0 });
    });
    const depth0 = await page.evaluate(() => window.__depth3d.getState().depth);
    await page.waitForFunction(
      (start) => window.__depth3d.getState().depth > start + 0.05,
      depth0,
      { timeout: 6000 }
    );
    const depth1 = await page.evaluate(() => window.__depth3d.getState().depth);
    await page.evaluate(() => window.__depth3d.clearInput());
    if (!(depth1 > depth0 + 0.05)) {
      throw new Error(`US-3D-03: depth did not increase (${depth0} → ${depth1})`);
    }
    shots.push({ id: "US-3D-03", file: await collect.shot("US-3D-03-depth") });
    console.log(`US-3D-03 ok — depth ${depth0.toFixed(2)} → ${depth1.toFixed(2)}`);

    // US-3D-04 — breath/urge HUD updates (fills use transform: scaleX)
    await page.evaluate(() => {
      window.__depth3d.setBreath({ o2: 0.55, co2: 0.42 });
    });
    await page.waitForTimeout(100);
    const breathAfter = await page.evaluate(() => {
      const o2Fill = document.getElementById("o2-fill");
      const co2Fill = document.getElementById("co2-fill");
      return {
        o2: window.__depth3d.getState().o2,
        co2: window.__depth3d.getState().co2,
        o2Tx: o2Fill?.style.transform || "",
        co2Tx: co2Fill?.style.transform || "",
      };
    });
    if (Math.abs(breathAfter.o2 - 0.55) > 0.05 || Math.abs(breathAfter.co2 - 0.42) > 0.05) {
      throw new Error(`US-3D-04: breath not applied ${JSON.stringify(breathAfter)}`);
    }
    const o2Scale = Number(/scaleX\(([^)]+)\)/.exec(breathAfter.o2Tx)?.[1]);
    const co2Scale = Number(/scaleX\(([^)]+)\)/.exec(breathAfter.co2Tx)?.[1]);
    if (!(o2Scale > 0.45 && o2Scale < 0.65) || !(co2Scale > 0.3 && co2Scale < 0.55)) {
      throw new Error(`US-3D-04: HUD fills not updated ${JSON.stringify(breathAfter)}`);
    }
    shots.push({ id: "US-3D-04", file: await collect.shot("US-3D-04-hud") });
    console.log("US-3D-04 ok — breath/urge HUD updates");

    // US-3D-05 — steering changes aim
    const yaw0 = await page.evaluate(() => window.__depth3d.getState().yaw);
    await page.evaluate(() => window.__depth3d.setInput({ steerX: -1, thrust: 0 }));
    await page.waitForTimeout(700);
    const yaw1 = await page.evaluate(() => window.__depth3d.getState().yaw);
    await page.evaluate(() => window.__depth3d.clearInput());
    if (!(Math.abs(yaw1 - yaw0) > 0.05)) {
      throw new Error(`US-3D-05: yaw unchanged (${yaw0} → ${yaw1})`);
    }
    shots.push({ id: "US-3D-05", file: await collect.shot("US-3D-05-steer") });
    console.log(`US-3D-05 ok — yaw ${yaw0.toFixed(3)} → ${yaw1.toFixed(3)}`);

    // US-3D-06 — surfacing recovers breath/urge
    await page.evaluate(() => {
      window.__depth3d.setBreath({ o2: 0.35, co2: 0.55 });
      window.__depth3d.setPose({ depth: 0.05, pitch: -0.2, zeroVelocity: true });
    });
    await page.waitForTimeout(900);
    const recovered = await page.evaluate(() => window.__depth3d.getState());
    if (!(recovered.o2 > 0.35) || !(recovered.co2 < 0.55)) {
      throw new Error(
        `US-3D-06: no recovery at surface o2=${recovered.o2} co2=${recovered.co2}`
      );
    }
    shots.push({ id: "US-3D-06", file: await collect.shot("US-3D-06-surface") });
    console.log(
      `US-3D-06 ok — recovery o2=${recovered.o2.toFixed(2)} co2=${recovered.co2.toFixed(2)}`
    );

    // US-3D-07 — blackout
    await page.evaluate(() => window.__depth3d.forceBlackout());
    await page.waitForFunction(
      () =>
        document.body.classList.contains("dead") &&
        !document.getElementById("fail")?.classList.contains("hidden"),
      null,
      { timeout: 5000 }
    );
    const failText = await page.locator("#fail .brand").innerText();
    if (!/Blackout/i.test(failText)) throw new Error(`US-3D-07: fail brand=${failText}`);
    shots.push({ id: "US-3D-07", file: await collect.shot("US-3D-07-blackout") });
    console.log("US-3D-07 ok — blackout panel");

    // US-3D-08 — retry
    await page.click("#retry-btn");
    await page.waitForFunction(
      () =>
        document.body.classList.contains("playing") &&
        document.getElementById("fail")?.classList.contains("hidden"),
      null,
      { timeout: 8000 }
    );
    const afterRetry = await page.evaluate(() => window.__depth3d.getState());
    if (!afterRetry.playing || afterRetry.dead) {
      throw new Error("US-3D-08: retry did not restart dive");
    }
    shots.push({ id: "US-3D-08", file: await collect.shot("US-3D-08-retry") });
    console.log("US-3D-08 ok — retry");

    collect.assertClean();
    writeManifest(SHOT_DIR, shots);
    console.log("3d-user-stories ok");
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
