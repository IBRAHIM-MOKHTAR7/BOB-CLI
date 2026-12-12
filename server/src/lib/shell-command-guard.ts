export type ShellRisk = "fatal" | "chained" | "safe";

export interface ShellAnalysis {
  risk: ShellRisk;

  reason: string;

  shellFree: boolean;
}

const FATAL_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [

  { pattern: /\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|--recursive)\s+(\/|~|\$HOME)(\s|$)/i, reason: "recursive delete of the filesystem root" },
  { pattern: /\brm\s+-[a-z]*f[a-z]*r[a-z]*\s+\/\s*$/i, reason: "recursive delete of /" },

  { pattern: /\bmkfs(\.[a-z0-9]+)?\b/i, reason: "filesystem format" },

  { pattern: /:\s*\(\s*\)\s*\{.*\}\s*;\s*:/, reason: "fork bomb" },
  { pattern: /\bdd\b[^\n]*\bof=\/dev\/(sd|nvme|disk)/i, reason: "raw disk write" },
  { pattern: />\s*\/dev\/(sd|nvme|disk)/i, reason: "raw disk write" },
  { pattern: /\b(format|diskpart|mkswap)\b/i, reason: "disk partitioning/format" },

  { pattern: /\b(del|erase|rd|rmdir)\s+(\/s\s*\/q|\/q\s*\/s)\s+[a-z]:\\?(\s|$)/i, reason: "recursive delete of a drive root" },

  { pattern: /\b(shutdown|reboot|halt|poweroff)\b/i, reason: "host shutdown" },
  { pattern: /\b(stop-computer|restart-computer)\b/i, reason: "host shutdown" },

  { pattern: /\btaskkill\b[^\n]*\/f[^\n]*\/im\s+(explorer|winlogon|lsass|svchost)\.exe/i, reason: "killing critical Windows processes" },
  { pattern: /\breg\s+delete\s+hklm/i, reason: "deleting machine registry keys" },
  { pattern: /\bmv\s+\/\s/i, reason: "moving the filesystem root" },
  { pattern: /\bchmod\s+(-[a-z]*\s+)*777\s+\/(\s|$)/i, reason: "world-writable filesystem root" },

  { pattern: /\b(curl|wget|iwr|invoke-webrequest)\b[^\n|]*\|\s*(sudo\s+)?(ba)?sh\b/i, reason: "piping a remote script into a shell" },
  { pattern: /\b(curl|wget)\b[^\n]*(-o|>)\s*[^\n]*(&&|;)\s*(sudo\s+)?chmod\s+\+x/i, reason: "downloading and executing a remote binary" },
  { pattern: /\b(base64|openssl)\b[^\n]*(--decode|-d)\b[^\n]*\|\s*(ba)?sh\b/i, reason: "decoding an obfuscated script into a shell" },
  { pattern: /\biex\s*\(\s*(irm|iwr|invoke-restmethod|invoke-webrequest|new-object\s+net\.webclient)/i, reason: "executing remote content via Invoke-Expression" },
  { pattern: /\bcertutil\b[^\n]*-urlcache[^\n]*-f/i, reason: "downloading a payload with certutil" },

  { pattern: /\bgit\s+push\b[^\n]*(--force|-f)\b[^\n]*\b(main|master)\b/i, reason: "force-push to the default branch" },
];

const SHELL_METACHARACTERS = /[;&|<>`$(){}[\]*?~\n\r]|\$\{|\$\(|\x00/;

const SAFE_SHELL_FREE = /^[a-z0-9 ._@:/\\-]+$/i;

export function analyzeShellCommand(command: string): ShellAnalysis {
  const normalized = command.trim();

  if (normalized.length === 0) {
    return { risk: "fatal", reason: "empty command", shellFree: false };
  }

  for (const { pattern, reason } of FATAL_PATTERNS) {
    if (pattern.test(normalized)) {
      return { risk: "fatal", reason, shellFree: false };
    }
  }

  if (SHELL_METACHARACTERS.test(normalized)) {
    return {
      risk: "chained",
      reason: "contains shell operators — it chains more than one action",
      shellFree: false,
    };
  }

  return { risk: "safe", reason: "single command without shell operators", shellFree: true };
}

export function parseArgv(command: string): string[] | null {
  const parts: string[] = [];
  let current = "";

  let quote: '"' | "'" | null = null;

  for (let i = 0; i < command.length; i++) {

    const char = command[i]!;

    if (quote) {

      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }

    if (/\s/.test(char)) {
      if (current) parts.push(current);
      current = "";
      continue;
    }

    if (!SAFE_SHELL_FREE.test(char)) return null;
    current += char;
  }

  if (quote) return null;
  if (current) parts.push(current);

  return parts.length > 0 ? parts : null;
}
