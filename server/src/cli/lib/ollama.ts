export interface OllamaModelInfo {
  id: string;
  size: string | null;
}

export type OllamaProbeResult =
  | { status: "ok"; baseUrl: string; models: OllamaModelInfo[] }
  | { status: "invalid"; baseUrl: string }
  | { status: "unreachable"; baseUrl: string };

function buildOllamaCandidates(baseUrl: string): string[] {
  const normalized = baseUrl.replace(/\/+$/, "");
  const candidates = [normalized];
  try {
    const url = new URL(normalized);
    if (url.hostname === "localhost") {
      url.hostname = "127.0.0.1";
      candidates.push(url.toString().replace(/\/+$/, ""));
    }
  } catch {
  }
  return candidates;
}

export async function probeOllamaTags(
  baseUrl: string,
  timeoutMs: number = 4000
): Promise<OllamaProbeResult> {
  const candidates = buildOllamaCandidates(baseUrl);

  for (const candidate of candidates) {
    try {
      const res = await fetch(`${candidate}/api/tags`, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) continue;

      try {
        const data = (await res.json()) as {
          models?: Array<{ name: string; size?: number }>;
        };
        const models = (data.models ?? []).map((m) => ({
          id: m.name,
          size: m.size ? `${(m.size / 1e9).toFixed(1)}GB` : null,
        }));
        return { status: "ok", baseUrl: candidate, models };
      } catch {
        return { status: "invalid", baseUrl: candidate };
      }
    } catch {
      continue;
    }
  }

  return { status: "unreachable", baseUrl: candidates[0] ?? baseUrl };
}
