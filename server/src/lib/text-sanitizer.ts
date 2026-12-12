const ANSI_PATTERN = /\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function stripAnsi(text: string): string {

  return text.replace(ANSI_PATTERN, "");
}

export function sanitizeTerminalOutput(text: string): string {

  return stripAnsi(text).replace(CONTROL_CHARS, "");
}

export interface TruncateResult {
  text: string;
  truncated: boolean;
  originalLength: number;
}

export function truncate(text: string, maxChars: number): TruncateResult {

  if (text.length <= maxChars) {
    return { text, truncated: false, originalLength: text.length };
  }

  return {
    text: `${text.slice(0, maxChars)}\n… (truncated — showed ${maxChars} of ${text.length} chars)`,
    truncated: true,
    originalLength: text.length,
  };
}

export function stripHtml(html: string): string {

  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")

    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")

    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}
