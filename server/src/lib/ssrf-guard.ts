import { lookup } from "node:dns/promises";

import net from "node:net";

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);

    this.name = "UnsafeUrlError";
  }
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "metadata",
  "metadata.google.internal",
  "instance-data",
]);

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];

const DEFAULT_PROTOCOLS = ["http:", "https:"] as const;

function isPrivateIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);

  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts as [number, number, number, number];

  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIpv6(address: string): boolean {

  const mapped = address.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return isPrivateIpv4(mapped[1]!);

  if (address === "::" || address === "::1") return true;
  if (address.startsWith("ff")) return true;
  if (address.startsWith("64:ff9b")) return true;
  if (address.startsWith("2001:db8")) return true;
  if (address.startsWith("fe8") || address.startsWith("fe9") ||
      address.startsWith("fea") || address.startsWith("feb")) {
    return true;
  }

  const firstHextet = Number.parseInt(address.split(":")[0] || "0", 16);
  if ((firstHextet & 0xfe00) === 0xfc00) return true;
  return false;
}

export function isPrivateAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return isPrivateIpv4(address);

  if (family === 6) return isPrivateIpv6(address.toLowerCase());

  return false;
}

function stripBrackets(hostname: string): string {

  return hostname.replace(/^\[/, "").replace(/\]$/, "");
}

export function parseRemoteUrl(
  rawUrl: string,
  allowedProtocols: readonly string[] = DEFAULT_PROTOCOLS
): URL {
  let url: URL;
  try {

    url = new URL(rawUrl);
  } catch {
    throw new UnsafeUrlError(`Not a valid absolute URL: ${rawUrl}`);
  }

  if (!allowedProtocols.includes(url.protocol)) {
    throw new UnsafeUrlError(
      `Only ${allowedProtocols.join(", ")} URLs are allowed (got "${url.protocol}")`
    );
  }

  if (url.username || url.password) {
    throw new UnsafeUrlError("URLs with embedded credentials are not allowed");
  }

  const hostname = stripBrackets(url.hostname).toLowerCase();
  if (!hostname) throw new UnsafeUrlError("URL has no hostname");

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new UnsafeUrlError(`Refusing to fetch internal host "${hostname}"`);
  }

  if (net.isIP(hostname) && isPrivateAddress(hostname)) {
    throw new UnsafeUrlError(`Refusing to fetch private address "${hostname}"`);
  }

  return url;
}

export async function assertPublicUrl(
  rawUrl: string,
  allowedProtocols: readonly string[] = DEFAULT_PROTOCOLS
): Promise<URL> {
  const url = parseRemoteUrl(rawUrl, allowedProtocols);
  const hostname = stripBrackets(url.hostname);

  if (net.isIP(hostname)) return url;

  let addresses: Array<{ address: string }>;
  try {

    addresses = await lookup(hostname, { all: true });
  } catch {
    throw new UnsafeUrlError(`Cannot resolve host "${hostname}"`);
  }
  if (addresses.length === 0) {
    throw new UnsafeUrlError(`Cannot resolve host "${hostname}"`);
  }

  for (const { address } of addresses) {
    if (isPrivateAddress(address)) {
      throw new UnsafeUrlError(
        `"${hostname}" resolves to the private address ${address} — refusing to fetch`
      );
    }
  }
  return url;
}

export interface GuardedFetchOptions extends RequestInit {

  maxRedirects?: number;
}

export async function fetchGuardedUrl(
  rawUrl: string,
  options: GuardedFetchOptions = {}
): Promise<Response> {
  const { maxRedirects = 5, ...init } = options;
  let current = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {

    const url = await assertPublicUrl(current);
    const response = await fetch(url, { ...init, redirect: "manual" });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      try {

        await response.body?.cancel();
      } catch {

      }
      if (!location) {
        throw new UnsafeUrlError("Redirect response without a Location header");
      }

      current = new URL(location, url).toString();
      continue;
    }

    return response;
  }

  throw new UnsafeUrlError(`Too many redirects (more than ${maxRedirects})`);
}
