import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  UnsafePathError,
  isInsideDirectory,
  isProtectedWriteTarget,
  resolveJailedPath,
  resolveWritablePath,
} from "../../src/lib/safe-path.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "bob-safepath-unit-"));

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("isProtectedWriteTarget - always-blocked files", () => {
  it.each([
    [".env", "primary env vars (explicitly blocked)"],
    [".env.local", "local env (explicitly blocked)"],
    [".env.production", "production env (startsWith .env.)"],
    [".env.staging", "staging env (startsWith .env.)"],
    [".env.ci", "CI/CD env (startsWith .env.)"],
    [".env.test", "test env (startsWith .env.)"],
  ] as const)("%s blocked - %s", (name) => {
    expect(isProtectedWriteTarget(path.join(root, name), root)).toBe(true);
  });

  it.each([
    [".npmrc", "npm registry token"],
    [".yarnrc", "yarn config"],
    [".netrc", "FTP/HTTP credentials"],
    [".gitconfig", "git global config"],
    [".bashrc", "bash shell config"],
    [".zshrc", "zsh shell config"],
    [".profile", "POSIX shell profile"],
  ] as const)("%s blocked - sensitive config file", (name) => {
    expect(isProtectedWriteTarget(path.join(root, name), root)).toBe(true);
  });

  it.each([
    ["id_rsa", "RSA SSH private key"],
    ["id_ed25519", "Ed25519 SSH private key"],
    ["authorized_keys", "authorized SSH keys"],
    ["credentials", "generic credentials file"],
  ] as const)("%s blocked - key/credentials", (name) => {
    expect(isProtectedWriteTarget(path.join(root, name), root)).toBe(true);
  });

  it.each([
    ["cert.pem", "PEM certificate"],
    ["server.key", ".key private key"],
    ["client.p12", "PKCS#12 bundle"],
    ["keystore.jks", "Java keystore"],
    ["tls.pfx", "PFX/PKCS#12 file"],
  ] as const)("%s blocked - certificate/cryptographic key", (name) => {
    expect(isProtectedWriteTarget(path.join(root, name), root)).toBe(true);
  });

  it.each([
    ["dockerfile", "Dockerfile (lowercase)"],
    ["docker-compose.yml", "Docker Compose"],
    ["docker-compose.dev.yml", "Docker Compose dev config"],
  ] as const)("%s blocked - executable Docker file", (name) => {
    expect(isProtectedWriteTarget(path.join(root, name), root)).toBe(true);
  });

  it.each([
    [".git", "git hooks executed on commit"],
    [".ssh", "SSH keys and known_hosts"],
    ["node_modules", "supply-chain payload injection"],
    [".aws", "AWS credentials"],
    [".gnupg", "GPG keys"],
  ] as const)("%s/some/file.txt blocked - fully blocked directory", (segment) => {
    expect(isProtectedWriteTarget(path.join(root, segment, "some", "file.txt"), root)).toBe(true);
  });
});

describe("isProtectedWriteTarget - .env.example allowed (fix 3.1 exception)", () => {
  it(".env.example is treated as unprotected (writable)", () => {
    expect(isProtectedWriteTarget(path.join(root, ".env.example"), root)).toBe(false);
  });

  it("resolveWritablePath for .env.example succeeds without throwing", () => {
    expect(() => resolveWritablePath(root, ".env.example")).not.toThrow();
  });
});

describe("isProtectedWriteTarget - allowed files", () => {
  it.each([
    ["src/index.ts", "regular source file"],
    ["src/lib/utils.ts", "helper library"],
    ["readme.md", "documentation"],
    ["package.json", "package manifest (not .npmrc)"],
    ["tsconfig.json", "TypeScript config"],
    [".gitignore", "git ignore list"],
  ] as const)("%s allowed - %s", (name) => {
    expect(isProtectedWriteTarget(path.join(root, name), root)).toBe(false);
  });
});

describe("resolveJailedPath - rejects path escapes", () => {
  it("rejects parent traversal .. outside workspace", () => {
    expect(() => resolveJailedPath(root, "../escape.txt")).toThrow(UnsafePathError);
  });

  it("rejects multiple .. segments", () => {
    expect(() => resolveJailedPath(root, "../../etc/passwd")).toThrow(UnsafePathError);
  });

  it("rejects null-byte injection", () => {
    expect(() => resolveJailedPath(root, "file\0.txt")).toThrow(UnsafePathError);
  });

  it("rejects null-byte in the middle of a path", () => {
    expect(() => resolveJailedPath(root, "src/\0/evil")).toThrow(UnsafePathError);
  });

  it.skipIf(process.platform !== "win32")(
    "rejects NTFS alternate data stream (file.txt:stream)",
    () => {
      expect(() => resolveJailedPath(root, "file.txt:stream")).toThrow(UnsafePathError);
    }
  );

  it("rejects operating on workspace root itself (without allowRoot)", () => {
    expect(() => resolveJailedPath(root, ".")).toThrow(UnsafePathError);
  });

  it("rejects absolute path outside root", () => {
    const outsidePath = path.resolve(os.tmpdir(), "outside.txt");
    expect(() => resolveJailedPath(root, outsidePath)).toThrow(UnsafePathError);
  });

  it("rejects empty string", () => {
    expect(() => resolveJailedPath(root, "")).toThrow(UnsafePathError);
  });

  it("rejects whitespace-only string", () => {
    expect(() => resolveJailedPath(root, "   ")).toThrow(UnsafePathError);
  });
});

describe("resolveJailedPath - allowed paths", () => {
  it("accepts a relative path and resolves it to absolute", () => {
    const resolved = resolveJailedPath(root, "src/index.ts");
    expect(resolved).toBe(path.resolve(root, "src/index.ts"));
  });

  it("accepts a simple filename", () => {
    const resolved = resolveJailedPath(root, "readme.md");
    expect(resolved).toBe(path.resolve(root, "readme.md"));
  });

  it("accepts workspace root when allowRoot: true", () => {
    const resolved = resolveJailedPath(root, ".", { allowRoot: true });
    expect(resolved).toBe(path.resolve(root));
  });

  it("accepts nested paths", () => {
    const resolved = resolveJailedPath(root, "a/b/c/d.txt");
    expect(resolved).toBe(path.resolve(root, "a/b/c/d.txt"));
  });
});

describe("resolveWritablePath - rejects secrets and blocked paths", () => {
  it.each([
    ".env",
    ".env.production",
    ".npmrc",
    "id_rsa",
    "cert.pem",
    "dockerfile",
  ])("%s throws UnsafePathError when attempting to write", (name) => {
    expect(() => resolveWritablePath(root, name)).toThrow(UnsafePathError);
  });

  it("rejects writing inside .git directory", () => {
    expect(() => resolveWritablePath(root, ".git/hooks/pre-commit")).toThrow(UnsafePathError);
  });

  it("rejects writing inside node_modules", () => {
    expect(() => resolveWritablePath(root, "node_modules/evil/index.js")).toThrow(UnsafePathError);
  });

  it("rejects .. escape even with a safe filename", () => {
    expect(() => resolveWritablePath(root, "../safe.txt")).toThrow(UnsafePathError);
  });
});

describe("resolveWritablePath - allowed files", () => {
  it.each([
    ["src/index.ts", "regular source code"],
    [".env.example", "committed environment template"],
    ["readme.md", "documentation"],
    ["data/output.json", "generated data file"],
  ] as const)("%s resolves to its absolute path", (name) => {
    const resolved = resolveWritablePath(root, name);
    expect(resolved).toBe(path.resolve(root, name));
  });
});

describe("isInsideDirectory - containment logic", () => {
  it("returns true for the root itself", () => {
    expect(isInsideDirectory(root, root)).toBe(true);
  });

  it("returns true for a direct child file", () => {
    expect(isInsideDirectory(root, path.join(root, "file.txt"))).toBe(true);
  });

  it("returns true for a deeply nested path", () => {
    expect(isInsideDirectory(root, path.join(root, "a", "b", "c", "file.ts"))).toBe(true);
  });

  it("returns false for a path outside the root", () => {
    expect(isInsideDirectory(root, path.join(root, "..", "outside.txt"))).toBe(false);
  });

  it("returns false for the filesystem root", () => {
    expect(isInsideDirectory(root, path.resolve("/"))).toBe(false);
  });
});
