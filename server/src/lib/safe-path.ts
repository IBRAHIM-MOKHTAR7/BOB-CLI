import fs from "node:fs";

import path from "node:path";

export class UnsafePathError extends Error {
  constructor(message: string) {
    super(message);

    this.name = "UnsafePathError";
  }
}

function canonical(value: string): string {
  const resolved = path.resolve(value);

  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

export function isInsideDirectory(rootDir: string, candidatePath: string): boolean {

  const relative = path.relative(canonical(rootDir), canonical(candidatePath));
  if (relative === "") return true;

  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

function deepestExistingAncestor(target: string): string {
  let current = target;

  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);

    if (parent === current) return current;
    current = parent;
  }
  return current;
}

export interface JailedPathOptions {

  allowRoot?: boolean;
}

export function resolveJailedPath(
  rootDir: string,
  requested: string = ".",
  options: JailedPathOptions = {}
): string {

  if (typeof requested !== "string" || requested.trim().length === 0) {
    throw new UnsafePathError("A non-empty relative path string is required");
  }

  if (requested.includes("\0")) {
    throw new UnsafePathError("Path contains a null byte");
  }

  const root = path.resolve(rootDir);

  if (!fs.existsSync(root)) {
    throw new UnsafePathError(`Working directory does not exist: ${root}`);
  }

  const target = path.resolve(root, requested);

  if (!isInsideDirectory(root, target)) {
    throw new UnsafePathError("Path escapes the working directory — not allowed");
  }

  if (!options.allowRoot && canonical(target) === canonical(root)) {
    throw new UnsafePathError("Refusing to operate on the working directory itself");
  }

  if (process.platform === "win32" && path.basename(target).includes(":")) {
    throw new UnsafePathError("Windows alternate data streams are not allowed");
  }

  const realRoot = fs.realpathSync(root);
  const realExisting = fs.realpathSync(deepestExistingAncestor(target));
  if (!isInsideDirectory(realRoot, realExisting)) {
    throw new UnsafePathError(
      "Path resolves outside the working directory (symlink escape) — not allowed"
    );
  }

  return target;
}

const FORBIDDEN_WRITE_SEGMENTS = new Set([".git", ".ssh", ".aws", ".gnupg", "node_modules"]);

const FORBIDDEN_WRITE_BASENAMES = new Set([
  ".env",
  ".env.local",
  ".env.production",
  ".npmrc",
  ".yarnrc",
  ".netrc",
  ".gitconfig",
  ".bashrc",
  ".zshrc",
  ".profile",
  "id_rsa",
  "id_ed25519",
  "authorized_keys",
  "credentials",
]);

export function isProtectedWriteTarget(absolutePath: string, rootDir: string): boolean {

  const relative = path.relative(path.resolve(rootDir), path.resolve(absolutePath));
  const segments = relative.split(/[\\/]+/).filter(Boolean);

  if (segments.some((segment) => FORBIDDEN_WRITE_SEGMENTS.has(segment.toLowerCase()))) return true;

  const basename = (segments.at(-1) ?? "").toLowerCase();
  if (FORBIDDEN_WRITE_BASENAMES.has(basename)) return true;

  if (basename.startsWith(".env.") && basename !== ".env.example") return true;

  if (/\.(pem|key|p12|pfx|keystore|jks)$/.test(basename)) return true;
  if (/^\.git(hub)?-credentials/.test(basename)) return true;

  if (basename.startsWith("docker-compose") || basename === "dockerfile") return true;

  return false;
}

export function resolveWritablePath(rootDir: string, requested: string): string {

  const target = resolveJailedPath(rootDir, requested);
  if (isProtectedWriteTarget(target, rootDir)) {
    throw new UnsafePathError(
      "Refusing to write to a protected path (secrets, .git, node_modules or config files)"
    );
  }
  return target;
}
