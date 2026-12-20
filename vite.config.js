import { fileURLToPath } from "node:url";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Make server-only settings from .env (PORT, …) visible
  // to server routes in `vite dev`. Production reads them via `node --env-file` (see `npm start`).
  const env = loadEnv(mode, process.cwd(), "");
  for (const [k, v] of Object.entries(env)) if (!(k in process.env)) process.env[k] = v;

  // TRACKIT_TARGET=desktop → SPA build: static files + index.html (for Tauri/WebView2).
  // Default (web) build is unchanged: SSR shell served by server/node.mjs.
  // Build kind is decided at BUILD time and stamped into the bundle. A production build is a commercial
  // "release" and MUST carry the public verification key; only an explicit unlicensed-test build may omit it.
  const buildKind = process.env.TRACKIT_BUILD_KIND || (mode === "production" ? "release" : "unlicensed-test");
  if (!["release", "unlicensed-test"].includes(buildKind)) throw new Error(`TRACKIT_BUILD_KIND must be release|unlicensed-test (got '${buildKind}')`);
  const pubkey = (process.env.VITE_TRACKIT_PUBKEY || process.env.TRACKIT_PUBKEY || "").trim();
  if (mode === "production" && buildKind === "release" && !/^[0-9a-fA-F]{64}$/.test(pubkey)) {
    throw new Error("REFUSING TO BUILD A RELEASE: VITE_TRACKIT_PUBKEY (64-hex Ed25519 PUBLIC key) is missing. Use TRACKIT_BUILD_KIND=unlicensed-test for a marked test build.");
  }
  if (!process.env.VITE_TRACKIT_PUBKEY && pubkey) process.env.VITE_TRACKIT_PUBKEY = pubkey;

  const desktop = process.env.TRACKIT_TARGET === "desktop";

  return {
    // `@/…` → `src/…` (same mapping as jsconfig.json).
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    define: { __TRACKIT_BUILD_KIND__: JSON.stringify(buildKind) },
    plugins: [
      tanstackStart({
        srcDirectory: "src",
        ...(desktop ? { spa: { enabled: true, prerender: { outputPath: "/index.html" } } } : {}),
      }),
      react(),
    ],
    ...(desktop ? { build: { outDir: "dist-desktop" } } : {}),
  };
});
