import fs from "fs/promises";

export async function ensureOwnerOnlyPermissions(
  filePath: string,
): Promise<void> {

  if (process.platform === "win32") return;
  try {
    await fs.chmod(filePath, 0o600);
  } catch {

  }
}
