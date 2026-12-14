import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { demoBuildEnabled } from "./src/lib/demoMode";

// base "./" — მუშაობს როგორც github.io/biograpi-reports/, ისე საკუთარ დომენზე.
// __DEMO_BUILD_ENABLED__ is a literal true/false so production builds drop demo code.
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const enableDemo = demoBuildEnabled(command === "build", env.VITE_ENABLE_DEMO, mode);
  return {
    plugins: [react()],
    base: "./",
    define: {
      __DEMO_BUILD_ENABLED__: JSON.stringify(enableDemo),
    },
    build: { chunkSizeWarningLimit: 1500 },
  };
});
