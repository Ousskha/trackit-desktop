const BRIGHTNESS_KEY = "vf-ui-brightness";
const VOLUME_KEY = "vf-ui-volume";
const EVENT = "vf-ui-prefs";

export const MIN_BRIGHTNESS = 45;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function read(key: string, fallback: number, min: number, max: number) {
  try {
    const raw = Number(localStorage.getItem(key));
    return Number.isFinite(raw) && localStorage.getItem(key) !== null
      ? clamp(Math.round(raw), min, max)
      : fallback;
  } catch {
    return fallback;
  }
}

export const getBrightness = () => read(BRIGHTNESS_KEY, 100, MIN_BRIGHTNESS, 100);
export const getVolume = () => read(VOLUME_KEY, 70, 0, 100);

function write(key: string, value: number) {
  try { localStorage.setItem(key, String(value)); } catch { /* private mode */ }
  window.dispatchEvent(new Event(EVENT));
}

export const setBrightness = (v: number) => write(BRIGHTNESS_KEY, clamp(Math.round(v), MIN_BRIGHTNESS, 100));
export const setVolume = (v: number) => write(VOLUME_KEY, clamp(Math.round(v), 0, 100));

export function subscribeUiPrefs(fn: () => void) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}
