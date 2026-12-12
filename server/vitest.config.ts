import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const serverRoot = path.dirname(fileURLToPath(import.meta.url));

const clientRoot = path.resolve(serverRoot, "..", "client");

export default defineConfig({
  resolve: {
    alias: {
      "@": clientRoot,
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
  },
});
