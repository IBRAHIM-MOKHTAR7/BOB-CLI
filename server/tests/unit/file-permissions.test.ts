import { describe, expect, it } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { ensureOwnerOnlyPermissions } from "../../src/cli/lib/file-permissions.js";

describe("ensureOwnerOnlyPermissions", () => {
  it("never throws when the file does not exist (best-effort)", async () => {

    await expect(
      ensureOwnerOnlyPermissions(
        path.join(os.tmpdir(), `no-such-${Date.now()}.tmp`),
      ),
    ).resolves.toBeUndefined();
  });

  it.runIf(process.platform !== "win32")(
    "applies 0600 to a real file on POSIX",
    async () => {

      const file = path.join(os.tmpdir(), `perm-${process.pid}-${Date.now()}`);
      await fs.writeFile(file, "secret", { mode: 0o644 });
      await ensureOwnerOnlyPermissions(file);
      const stat = await fs.stat(file);
      expect(stat.mode & 0o777).toBe(0o600);
      await fs.rm(file, { force: true });
    },
  );

  it.runIf(process.platform === "win32")(
    "returns early on Windows without throwing",
    async () => {

      await expect(ensureOwnerOnlyPermissions("C:\\bob\\token.json")).resolves.toBeUndefined();
    },
  );
});
