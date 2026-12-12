import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  UnsafePathError,
  isProtectedWriteTarget,
  resolveJailedPath,
  resolveWritablePath,
} from "../../src/lib/safe-path.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "bob-safepath-preserve-"));

describe("Property 2: Preservation - sensitive write targets remain blocked (req 3.1)", () => {
  it.each([
    [".env", "primary environment variables"],
    [".env.local", "local environment variables"],
    [".env.production", "production environment variables"],
    [".env.staging", "staging environment variables (startsWith rule)"],
    [".npmrc", "npm registry token"],
    ["id_rsa", "SSH private key"],
    ["cert.pem", "PEM certificate/key"],
    ["docker-compose.yml", "executable compose config"],
    ["dockerfile", "Dockerfile runs commands at build time"],
  ] as const)("%s must remain a protected write target", (name, _reason) => {
    expect(isProtectedWriteTarget(path.join(root, name), root)).toBe(true);
  });

  it.each([
    [".git", "hooks execute on git commit"],
    ["node_modules", "dependency supply-chain tampering"],
    [".ssh", "SSH keys and config"],
  ] as const)("%s/... must remain a fully blocked directory", (segment, _reason) => {
    expect(isProtectedWriteTarget(path.join(root, segment, "some", "file.txt"), root)).toBe(true);
  });

  it.each([
    ["src/index.ts", "regular source file"],
    ["readme.md", "regular documentation"],
  ] as const)("%s must remain writable", (name, _reason) => {
    expect(isProtectedWriteTarget(path.join(root, name), root)).toBe(false);

    expect(() => resolveWritablePath(root, name)).not.toThrow();
  });
});

describe("Property 2: Preservation - resolveJailedPath rejects path escapes", () => {
  it("rejects parent directory traversal with ..", () => {
    expect(() => resolveJailedPath(root, "../escape.txt")).toThrow(UnsafePathError);
  });

  it("rejects null-byte injection", () => {
    expect(() => resolveJailedPath(root, "file\0.txt")).toThrow(UnsafePathError);
  });

  it.skipIf(process.platform !== "win32")(
    "rejects NTFS alternate data streams (file.txt:stream)",
    () => {
      expect(() => resolveJailedPath(root, "file.txt:stream")).toThrow(UnsafePathError);
    }
  );

  it("allows normal paths inside the workspace and resolves them", () => {
    const resolved = resolveJailedPath(root, "src/index.ts");
    expect(resolved).toBe(path.resolve(root, "src/index.ts"));
  });

  it("rejects operating on the workspace root itself by default (without allowRoot)", () => {
    expect(() => resolveJailedPath(root, ".")).toThrow(UnsafePathError);
  });
});
