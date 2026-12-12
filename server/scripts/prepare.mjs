#!/usr/bin/env node

import { existsSync } from "node:fs";
import { execSync } from "node:child_process";

function hasTypeScript() {

  const candidates = [
    "node_modules/typescript/bin/tsc",
    "node_modules/typescript/lib/tsc.js",
    "node_modules/.bin/tsc",
  ];
  return candidates.some((candidate) => existsSync(candidate));
}

if (!hasTypeScript()) {
  console.log(
    "[bob] typescript is not installed (--omit=dev?), skipping the build. " +
      "Run `npm run build` before installing this package globally."
  );
  process.exit(0);
}

try {
  execSync("npm run build", { stdio: "inherit", env: process.env });
} catch (error) {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(`[bob] build failed: ${detail}`);
  process.exit(1);
}
