import { createStart } from "@tanstack/react-start";

// Trackit is a personal, fully offline app: no platform middleware, no
// external auth. Server functions and routes run locally as-is.
export const startInstance = createStart(() => ({}));
