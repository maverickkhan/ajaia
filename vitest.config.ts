import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // No DOM environment needed: @tiptap/html/server builds its own happy-dom
    // Window per call and closes it again.
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
