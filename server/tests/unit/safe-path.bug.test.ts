import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isProtectedWriteTarget, resolveWritablePath } from "../../src/lib/safe-path.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "bob-safepath-bug-"));

describe("Property 1: Bug Condition - .env.example is not blocked as a secret (bug 1.1)", () => {
  it("isProtectedWriteTarget: .env.example should not be treated as a protected target", () => {
    const target = path.join(root, ".env.example");

    expect(isProtectedWriteTarget(target, root)).toBe(false);
  });

  it("resolveWritablePath: writing .env.example inside the workspace should succeed", () => {
    expect(() => resolveWritablePath(root, ".env.example")).not.toThrow();
  });
});
