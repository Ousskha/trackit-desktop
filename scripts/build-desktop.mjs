// Cross-platform (Windows/Linux/macOS) wrapper: builds the static SPA bundle into dist-desktop/client.
process.env.TRACKIT_TARGET = "desktop";
const { createBuilder } = await import("vite");
const builder = await createBuilder({ mode: "production" });
await builder.buildApp();
