// Background-removal worker. Runs the bundled U²-Net "silueta" model with onnxruntime-web (WASM),
// completely offline: the model and runtime are served from /ai/ by the app itself.
import * as ort from "onnxruntime-web/wasm";

const SIZE = 320;
let sessionPromise = null;

function getSession() {
  if (!sessionPromise) {
    ort.env.wasm.wasmPaths = "/ai/";
    ort.env.wasm.numThreads = 1; // no cross-origin isolation needed, lowest memory
    ort.env.wasm.proxy = false;
    sessionPromise = ort.InferenceSession.create("/ai/silueta.onnx", {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all",
    });
  }
  return sessionPromise;
}

self.onmessage = async (event) => {
  const { id, type, rgba } = event.data || {};
  try {
    if (type === "warmup") {
      await getSession();
      self.postMessage({ id, ok: true });
      return;
    }
    const session = await getSession();
    const pixels = SIZE * SIZE;
    const data = new Float32Array(3 * pixels);
    let max = 1e-6;
    for (let i = 0; i < pixels; i++) {
      const m = Math.max(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
      if (m > max) max = m;
    }
    const mean = [0.485, 0.456, 0.406];
    const std = [0.229, 0.224, 0.225];
    for (let i = 0; i < pixels; i++) {
      for (let c = 0; c < 3; c++) data[c * pixels + i] = (rgba[i * 4 + c] / max - mean[c]) / std[c];
    }
    const input = new ort.Tensor("float32", data, [1, 3, SIZE, SIZE]);
    const results = await session.run({ [session.inputNames[0]]: input });
    const out = results[session.outputNames[0]].data;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < pixels; i++) {
      if (out[i] < lo) lo = out[i];
      if (out[i] > hi) hi = out[i];
    }
    const mask = new Uint8ClampedArray(pixels);
    const range = Math.max(hi - lo, 1e-6);
    for (let i = 0; i < pixels; i++) mask[i] = Math.round(((out[i] - lo) / range) * 255);
    self.postMessage({ id, ok: true, mask }, [mask.buffer]);
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error && error.message ? error.message : error) });
  }
};
