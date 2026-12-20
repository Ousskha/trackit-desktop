// Tiny WebAudio beep — no asset required
import { getVolume } from "./ui-prefs";

let ctx: AudioContext | null = null;

function getCtx() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    } catch {
      ctx = null;
    }
  }
  return ctx;
}

export function beep(kind: "success" | "warn" | "error" = "success") {
  const c = getCtx();
  if (!c) return;
  const freq = kind === "success" ? 880 : kind === "warn" ? 520 : 280;
  const peak = Math.max(0.0001, 0.18 * (getVolume() / 100));
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.exponentialRampToValueAtTime(peak, c.currentTime + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.22);
  o.connect(g).connect(c.destination);
  o.start();
  o.stop(c.currentTime + 0.24);
}
