#!/usr/bin/env node
/**
 * 3D user-story e2e (owns: bootstrap / game.js path).
 * Story ids: US-3D-01 … US-3D-13 — see docs/USER_STORIES.md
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

/** @param {{ x: number, y: number, width: number, height: number }} a */
/** @param {{ x: number, y: number, width: number, height: number }} b */
function overlapArea(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const w = x2 - x1;
  const h = y2 - y1;
  if (w <= 0 || h <= 0) return 0;
  return w * h;
}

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

async function hudHitBoxes(page) {
  return page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.classList.contains("hidden")) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return null;
      return { x: r.x, y: r.y, width: r.width, height: r.height, sel };
    };
    return {
      mute: box("#mute-btn"),
      thrust: box("#thrust-track"),
      stick: box("#stick-base"),
      controls: box("#controls"),
      coach: box("#coach"),
      touchHint: box("#touch-hint"),
      fallback: box("#webgl-fallback"),
      start: box("#start-btn"),
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });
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

    // US-3D-09 — mute not overlapped by kick/aim (desktop + phone)
    const viewports = [
      { name: "desk", width: 1280, height: 720 },
      { name: "phone", width: 390, height: 844 },
      { name: "small", width: 360, height: 640 },
      { name: "landscape", width: 844, height: 390 },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(120);
      // Ensure dive chrome visible after retry from US-3D-08
      const playingNow = await page.evaluate(() =>
        document.body.classList.contains("playing")
      );
      if (!playingNow) await clickDive(page);
      await page.evaluate(() => {
        window.__depth3d.setPose({ depth: 3, pitch: 0.4, zeroVelocity: true });
        // Force early coach beat so coach is measurable for US-3D-10
        const st = window.__depth3d.getState();
        void st;
      });
      // Nudge coach elapsed via internal state: restart coach window
      await page.evaluate(() => {
        const s = window.__depth3d.getState();
        if (!s.playing) return;
        // coachElapsed is not exposed — poke Dive coach by resetting dive briefly
      });
      const boxes = await hudHitBoxes(page);
      if (!boxes.mute || !boxes.thrust) {
        throw new Error(`US-3D-09: missing mute/thrust at ${vp.name}`);
      }
      const muteThrust = overlapArea(boxes.mute, boxes.thrust);
      const muteStick = boxes.stick ? overlapArea(boxes.mute, boxes.stick) : 0;
      if (muteThrust > 0 || muteStick > 0) {
        throw new Error(
          `US-3D-09: mute overlaps controls at ${vp.name} mute×thrust=${muteThrust} mute×stick=${muteStick} ${JSON.stringify(boxes)}`
        );
      }
      const hit = await page.evaluate(() => {
        const mute = document.getElementById("mute-btn");
        const r = mute.getBoundingClientRect();
        const cx = r.x + r.width / 2;
        const cy = r.y + r.height / 2;
        const top = document.elementFromPoint(cx, cy);
        const stack = document.elementsFromPoint(cx, cy).slice(0, 5).map((el) => ({
          id: el.id || null,
          tag: el.tagName,
          pe: getComputedStyle(el).pointerEvents,
        }));
        return {
          id: top?.id || null,
          tag: top?.tagName || null,
          pe: top ? getComputedStyle(top).pointerEvents : null,
          parent: mute.parentElement?.id || null,
          stack,
        };
      });
      if (hit.id !== "mute-btn") {
        throw new Error(
          `US-3D-09: elementFromPoint at mute center is ${JSON.stringify(hit)} @ ${vp.name}`
        );
      }
      if (hit.parent !== "app") {
        throw new Error(
          `US-3D-09: mute must be outside #hud (parent=${hit.parent}) @ ${vp.name}`
        );
      }
      // Pause rAF: software GL (~few fps) starves Playwright actionability and looks like
      // "click intercepted" even when elementFromPoint is mute.
      await page.evaluate(() => window.__depth3d.setPaused(true));
      const pressed0 = await page.getAttribute("#mute-btn", "aria-pressed");
      const t0 = Date.now();
      await page.click("#mute-btn", { timeout: 5000 });
      await page.click("#mute-btn", { timeout: 5000 }); // restore
      const clickMs = Date.now() - t0;
      const pressed1 = await page.getAttribute("#mute-btn", "aria-pressed");
      await page.evaluate(() => window.__depth3d.setPaused(false));
      if (pressed1 !== pressed0) {
        throw new Error(
          `US-3D-09: mute did not restore aria-pressed (${pressed0}→${pressed1}) @ ${vp.name}`
        );
      }
      if (clickMs > 2500) {
        throw new Error(
          `US-3D-09: mute clicks too slow (${clickMs}ms) while paused @ ${vp.name}`
        );
      }
      shots.push({
        id: "US-3D-09",
        file: await collect.shot(`US-3D-09-mute-${vp.name}`),
      });
      console.log(`US-3D-09 ok — mute clear @ ${vp.name} (${clickMs}ms)`);
    }

    // US-3D-10 — coach / touch-hint clear of Aim·Kick on phone sizes
    for (const vp of [
      { name: "phone", width: 390, height: 844 },
      { name: "small", width: 360, height: 640 },
      { name: "landscape", width: 844, height: 390 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(120);
      // Fresh dive so coach + touch-hint are visible
      await page.evaluate(() => {
        if (window.__depth3d.getState().dead) return;
      });
      const dead = await page.evaluate(() => window.__depth3d.getState().dead);
      if (dead) {
        await page.click("#retry-btn");
        await page.waitForFunction(
          () => document.body.classList.contains("playing"),
          null,
          { timeout: 8000 }
        );
      } else if (
        !(await page.evaluate(() => document.body.classList.contains("playing")))
      ) {
        await clickDive(page);
      } else {
        // Restart dive to re-show coach window
        await page.evaluate(() => {
          document.getElementById("retry-btn")?.click();
        });
        // Force reset via Dive path: blackout then retry is heavy — call start flow
        await page.evaluate(() => {
          // Re-trigger resetDive by clicking Dive only on title; use forceBlackout+retry
          window.__depth3d.forceBlackout();
        });
        await page.waitForSelector("#retry-btn", { state: "visible" });
        await page.click("#retry-btn");
        await page.waitForFunction(
          () => document.body.classList.contains("playing"),
          null,
          { timeout: 8000 }
        );
      }
      await page.waitForTimeout(200);
      // Ensure coach visible in first beat
      await page.waitForFunction(
        () => {
          const coach = document.getElementById("coach");
          const hint = document.getElementById("touch-hint");
          const coachOn = coach && !coach.classList.contains("hidden") && coach.textContent;
          const hintOn = hint && !hint.classList.contains("hidden");
          return Boolean(coachOn || hintOn);
        },
        null,
        { timeout: 5000 }
      );
      const boxes = await hudHitBoxes(page);
      const padTargets = [boxes.thrust, boxes.stick].filter(Boolean);
      for (const textEl of [boxes.coach, boxes.touchHint].filter(Boolean)) {
        for (const pad of padTargets) {
          const area = overlapArea(textEl, pad);
          if (area > 4) {
            throw new Error(
              `US-3D-10: ${textEl.sel} overlaps ${pad.sel} by ${area}px² at ${vp.name}`
            );
          }
        }
        // Not clipped off the bottom safe viewport
        if (textEl.y + textEl.height > boxes.vh - 2) {
          throw new Error(
            `US-3D-10: ${textEl.sel} clipped at bottom on ${vp.name}`
          );
        }
        if (textEl.x < 1 || textEl.x + textEl.width > boxes.vw - 1) {
          // Allow slight subpixel; hard clip only
          if (textEl.x + textEl.width > boxes.vw + 1 || textEl.x < -1) {
            throw new Error(
              `US-3D-10: ${textEl.sel} horizontally clipped on ${vp.name}`
            );
          }
        }
      }
      shots.push({
        id: "US-3D-10",
        file: await collect.shot(`US-3D-10-coach-${vp.name}`),
      });
      console.log(`US-3D-10 ok — coach/hint clear @ ${vp.name}`);
    }

    // US-3D-11 — WebGL context-loss fallback + restore; no dead Dive CTA
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(80);
    if (!(await page.evaluate(() => document.body.classList.contains("playing")))) {
      await clickDive(page);
    }
    await page.evaluate(() => window.__depth3d.loseContext());
    await page.waitForFunction(
      () =>
        document.body.classList.contains("webgl-lost") &&
        !document.getElementById("webgl-fallback")?.classList.contains("hidden"),
      null,
      { timeout: 5000 }
    );
    const lostUi = await page.evaluate(() => {
      const hint = document.getElementById("hint");
      const start = document.getElementById("start-btn");
      const fallback = document.getElementById("webgl-fallback");
      const retry = document.getElementById("webgl-retry-btn");
      return {
        hintHidden: hint?.classList.contains("hidden"),
        startDisabled: Boolean(start?.disabled),
        fallbackVisible: fallback && !fallback.classList.contains("hidden"),
        retryVisible: Boolean(retry && retry.offsetParent !== null),
        bodyLost: document.body.classList.contains("webgl-lost"),
      };
    });
    if (!lostUi.fallbackVisible || !lostUi.retryVisible || !lostUi.bodyLost) {
      throw new Error(`US-3D-11: fallback not shown ${JSON.stringify(lostUi)}`);
    }
    if (!lostUi.hintHidden) {
      throw new Error("US-3D-11: title/Dive still visible during context loss");
    }
    shots.push({ id: "US-3D-11", file: await collect.shot("US-3D-11-webgl-lost") });
    console.log("US-3D-11 ok — context-loss fallback");

    await page.click("#webgl-retry-btn");
    await page.waitForFunction(
      () =>
        !document.body.classList.contains("webgl-lost") &&
        document.getElementById("webgl-fallback")?.classList.contains("hidden") &&
        window.__depth3d &&
        !window.__depth3d.isContextLost(),
      null,
      { timeout: 10000 }
    );
    shots.push({
      id: "US-3D-11",
      file: await collect.shot("US-3D-11-webgl-restored"),
    });
    console.log("US-3D-11 ok — context restored");

    // US-3D-12 — diver profile picker selectable + persisted
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await waitReady(page);
    await page.evaluate(() => localStorage.removeItem("depth.diverProfile"));
    await page.reload({ waitUntil: "networkidle" });
    await waitReady(page);
    const defaultProfile = await page.evaluate(() => window.__depth3d.getState().profileId);
    if (defaultProfile !== "beginner") {
      throw new Error(`US-3D-12: default profile=${defaultProfile}`);
    }
    await page.click('#profile-picker [data-profile="pro"]');
    const selected = await page.evaluate(() => {
      const btn = document.querySelector('#profile-picker [data-profile="pro"]');
      return {
        profileId: window.__depth3d.getState().profileId,
        checked: btn?.getAttribute("aria-checked"),
        stored: localStorage.getItem("depth.diverProfile"),
      };
    });
    if (selected.profileId !== "pro" || selected.checked !== "true" || selected.stored !== "pro") {
      throw new Error(`US-3D-12: select failed ${JSON.stringify(selected)}`);
    }
    await page.reload({ waitUntil: "networkidle" });
    await waitReady(page);
    const persisted = await page.evaluate(() => ({
      profileId: window.__depth3d.getState().profileId,
      checked: document
        .querySelector('#profile-picker [data-profile="pro"]')
        ?.getAttribute("aria-checked"),
    }));
    if (persisted.profileId !== "pro" || persisted.checked !== "true") {
      throw new Error(`US-3D-12: persist failed ${JSON.stringify(persisted)}`);
    }
    shots.push({ id: "US-3D-12", file: await collect.shot("US-3D-12-profile") });
    console.log("US-3D-12 ok — profile select + persist");

    // US-3D-13 — look-up Snell's window path (visual QA + env cubemap)
    await clickDive(page);
    await page.evaluate(() => {
      window.__depth3d.setVisualQa({
        depth: 8,
        mode: "lookup",
        lookTilt: 0,
        yaw: 0.05,
        pitch: 0.02,
        hideHud: true,
      });
    });
    await page.waitForTimeout(500);
    const snell = await page.evaluate(() => {
      const st = window.__depth3d.getState();
      const meta = window.__depth3d.getAtmosphereMeta?.() || {};
      return {
        mode: st.qaCameraMode,
        depth: st.depth,
        envReady: meta.envReady,
        envMapSize: meta.envMapSize,
        quality: meta.quality,
      };
    });
    if (snell.mode !== "lookup") {
      throw new Error(`US-3D-13: expected lookup mode, got ${snell.mode}`);
    }
    if (!(snell.depth > 7 && snell.depth < 9)) {
      throw new Error(`US-3D-13: depth not set for look-up (${snell.depth})`);
    }
    if (!snell.envReady) {
      throw new Error("US-3D-13: underwater env cubemap not ready after look-up");
    }
    if (!(snell.envMapSize >= 16)) {
      throw new Error(`US-3D-13: env map size missing (${snell.envMapSize})`);
    }
    shots.push({ id: "US-3D-13", file: await collect.shot("US-3D-13-snell-lookup") });
    console.log(
      `US-3D-13 ok — Snell look-up envReady size=${snell.envMapSize} quality=${snell.quality}`
    );

    // US-3D-14 — shared flow field advects jellyfish
    await page.evaluate(() => {
      window.__depth3d.clearVisualQa?.();
      window.__depth3d.setPaused?.(false);
      window.__depth3d.setPose({ depth: 18, yaw: 0.2, pitch: 0.4, zeroVelocity: true });
      window.__depth3d.focusJellies?.();
    });
    const flow = await page.evaluate(() => window.__depth3d.getFlowSample(0, -18, 0, 10));
    if (!(Math.hypot(flow.vx, flow.vy, flow.vz) > 0.015)) {
      throw new Error(`US-3D-14: flow sample too weak ${JSON.stringify(flow)}`);
    }
    const j0 = await page.evaluate(() => window.__depth3d.getJellies());
    if (!(j0.length >= 2)) {
      throw new Error(`US-3D-14: expected jellies, got ${j0.length}`);
    }
    await page.waitForTimeout(1100);
    const j1 = await page.evaluate(() => window.__depth3d.getJellies());
    const drifted = j0.some((a, i) => {
      const b = j1[i];
      if (!b) return false;
      return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 0.04;
    });
    if (!drifted) {
      throw new Error("US-3D-14: jellyfish did not move under flow advection");
    }
    shots.push({ id: "US-3D-14", file: await collect.shot("US-3D-14-flow-jellies") });
    console.log(
      `US-3D-14 ok — flow |v|=${Math.hypot(flow.vx, flow.vy, flow.vz).toFixed(3)} jellies=${j0.length}`
    );

    // US-3D-15 — OTS diver readability + nadir Snell tilt damp vs oblique
    await page.evaluate(() => {
      window.__depth3d.setVisualQa({
        depth: 8,
        mode: "ots",
        yaw: 0.4,
        pitch: 0.35,
        hideHud: true,
      });
    });
    await page.waitForTimeout(400);
    const otsFrame = await page.evaluate(() => {
      const f = window.__depth3d.getFramingMeta?.() || {};
      return { camDist: f.camDist, fov: f.fov, mode: f.mode };
    });
    if (otsFrame.mode !== "ots") {
      throw new Error(`US-3D-15: expected ots mode, got ${otsFrame.mode}`);
    }
    if (!(otsFrame.camDist > 1.2 && otsFrame.camDist < 3.6)) {
      throw new Error(`US-3D-15: OTS cam too far/near (${otsFrame.camDist})`);
    }
    if (!(otsFrame.fov > 36 && otsFrame.fov < 52)) {
      throw new Error(`US-3D-15: unexpected OTS fov (${otsFrame.fov})`);
    }
    await page.evaluate(() => {
      window.__depth3d.setVisualQa({
        depth: 5,
        mode: "lookup",
        lookTilt: 0,
        yaw: 0.04,
        pitch: 0.02,
        hideHud: true,
      });
    });
    await page.waitForTimeout(200);
    const nadirTilt = await page.evaluate(
      () => window.__depth3d.getAtmosphereMeta?.()?.waveTilt
    );
    await page.evaluate(() => {
      window.__depth3d.setVisualQa({
        depth: 5,
        mode: "lookup",
        lookTilt: 30,
        yaw: 0.04,
        pitch: 0.02,
        hideHud: true,
      });
    });
    await page.waitForTimeout(200);
    const obliqueTilt = await page.evaluate(
      () => window.__depth3d.getAtmosphereMeta?.()?.waveTilt
    );
    if (!(typeof nadirTilt === "number" && typeof obliqueTilt === "number")) {
      throw new Error(`US-3D-15: missing waveTilt nadir=${nadirTilt} oblique=${obliqueTilt}`);
    }
    if (!(nadirTilt < obliqueTilt * 0.95)) {
      throw new Error(
        `US-3D-15: nadir waveTilt should be damped vs oblique (${nadirTilt} vs ${obliqueTilt})`
      );
    }
    shots.push({ id: "US-3D-15", file: await collect.shot("US-3D-15-ots-readable") });
    console.log(
      `US-3D-15 ok — camDist=${otsFrame.camDist.toFixed(2)} fov=${otsFrame.fov.toFixed(1)} tilt ${nadirTilt.toFixed(3)}<${obliqueTilt.toFixed(3)}`
    );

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
