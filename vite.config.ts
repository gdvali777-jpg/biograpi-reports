import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" — მუშაობს როგორც github.io/biograpi-reports/, ისე საკუთარ დომენზე
export default defineConfig({ plugins: [react()], base: "./", build: { chunkSizeWarningLimit: 1500 } });
