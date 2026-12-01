import { audioFilterHz, audioVolumeAtDepth, clamp } from "./helpers.js";

/**
 * FG-5 / Slice 3 — optional mute-safe underwater bed.
 */

export function createAudioBed() {
  const audio = {
    ctx: null,
    master: null,
    filter: null,
    muted: true,
    started: false,
  };

  function ensure() {
    if (audio.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = 62;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.045;
    osc.connect(humGain);
    humGain.connect(master);

    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.35;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 480;
    filter.Q.value = 0.6;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.028;
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(master);

    osc.start();
    noise.start();
    audio.ctx = ctx;
    audio.master = master;
    audio.filter = filter;
  }

  function setMuted(muted) {
    audio.muted = muted;
    const btn = document.getElementById("mute-btn");
    if (btn) {
      btn.textContent = muted ? "Sound off" : "Sound on";
      btn.setAttribute("aria-pressed", muted ? "true" : "false");
    }
    if (!audio.master || !audio.ctx) return;
    const now = audio.ctx.currentTime;
    audio.master.gain.cancelScheduledValues(now);
    audio.master.gain.linearRampToValueAtTime(muted ? 0 : 0.85, now + 0.25);
  }

  function start() {
    ensure();
    if (!audio.ctx) return;
    audio.ctx.resume?.();
    audio.started = true;
    setMuted(false);
  }

  function toggleMute() {
    ensure();
    audio.ctx?.resume?.();
    setMuted(!audio.muted);
  }

  function update(depth) {
    if (!audio.ctx || !audio.filter || audio.muted) return;
    const target = audioFilterHz(depth);
    const cur = audio.filter.frequency.value;
    audio.filter.frequency.value = cur + (target - cur) * 0.12;
    const vol = audioVolumeAtDepth(depth);
    const now = audio.ctx.currentTime;
    audio.master.gain.linearRampToValueAtTime(clamp(vol, 0, 1), now + 0.1);
  }

  function bindMuteButton() {
    const muteBtn = document.getElementById("mute-btn");
    if (!muteBtn) return;
    muteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMute();
    });
  }

  return {
    get started() {
      return audio.started;
    },
    start,
    update,
    toggleMute,
    setMuted,
    bindMuteButton,
  };
}
