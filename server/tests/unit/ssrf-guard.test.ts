import { describe, expect, it, vi } from "vitest";
import {
  UnsafeUrlError,
  assertPublicUrl,
  fetchGuardedUrl,
  isPrivateAddress,
  parseRemoteUrl,
} from "../../src/lib/ssrf-guard.js";

describe("parseRemoteUrl - accepts valid public URLs", () => {
  it.each([
    "http://example.com",
    "https://api.github.com",
    "https://www.google.com/search?q=test",
    "http://subdomain.example.org:8080/path",
  ])("%s parses successfully", (url) => {
    expect(() => parseRemoteUrl(url)).not.toThrow();
  });
});

describe("parseRemoteUrl - rejects disallowed protocols", () => {
  it.each([
    ["file:///etc/passwd", "file:"],
    ["ftp://example.com", "ftp:"],
    ["gopher://localhost/", "gopher:"],
    ["data:text/html,<script>alert(1)</script>", "data:"],
  ])("%s rejected - disallowed protocol: %s", (url, _protocol) => {
    expect(() => parseRemoteUrl(url)).toThrow(UnsafeUrlError);
    expect(() => parseRemoteUrl(url)).toThrow(/only.*allowed/i);
  });
});

describe("parseRemoteUrl - rejects embedded credentials", () => {
  it.each([
    "http://user:pass@example.com",
    "https://admin:secret@api.internal",
    "http://user@example.com",
  ])("%s rejected - embedded credentials", (url) => {
    expect(() => parseRemoteUrl(url)).toThrow(UnsafeUrlError);
    expect(() => parseRemoteUrl(url)).toThrow(/embedded credentials/i);
  });
});

describe("parseRemoteUrl - rejects known internal hostnames", () => {
  it.each([
    "http://localhost",
    "http://localhost.localdomain/api",
    "http://ip6-localhost",
    "http://metadata/latest/meta-data",
    "http://metadata.google.internal",
    "http://instance-data",
  ])("%s rejected - blocked internal hostname", (url) => {
    expect(() => parseRemoteUrl(url)).toThrow(UnsafeUrlError);
    expect(() => parseRemoteUrl(url)).toThrow(/internal host/i);
  });
});

describe("parseRemoteUrl - rejects internal domain suffixes", () => {
  it.each([
    "http://app.localhost",
    "http://service.local",
    "http://api.internal",
    "http://router.home.arpa",
  ])("%s rejected - blocked internal domain suffix", (url) => {
    expect(() => parseRemoteUrl(url)).toThrow(UnsafeUrlError);
    expect(() => parseRemoteUrl(url)).toThrow(/internal host/i);
  });
});

describe("parseRemoteUrl - rejects literal private IP addresses", () => {
  it.each([
    "http://127.0.0.1",
    "http://10.0.0.1",
    "http://192.168.1.1",
    "http://172.16.0.1",
    "http://169.254.169.254",
    "http://[::1]",
    "http://[fe80::1]",
  ])("%s rejected - literal private IP address", (url) => {
    expect(() => parseRemoteUrl(url)).toThrow(UnsafeUrlError);
    expect(() => parseRemoteUrl(url)).toThrow(/private address/i);
  });
});

describe("parseRemoteUrl - rejects relative or empty URLs", () => {
  it("rejects relative URL", () => {
    expect(() => parseRemoteUrl("/relative/path")).toThrow(UnsafeUrlError);
  });

  it("rejects URL without host", () => {
    expect(() => parseRemoteUrl("http://")).toThrow(UnsafeUrlError);
  });

  it("rejects empty string", () => {
    expect(() => parseRemoteUrl("")).toThrow(UnsafeUrlError);
  });
});

describe("isPrivateAddress - private/loopback IPv4 addresses", () => {
  it.each([
    ["0.0.0.0", '"this network"'],
    ["10.0.0.1", "private 10.x"],
    ["10.255.255.255", "private 10.x (upper bound)"],
    ["127.0.0.1", "loopback"],
    ["127.255.255.254", "loopback (any 127.x address)"],
    ["100.64.0.1", "carrier-grade NAT"],
    ["100.127.255.255", "carrier-grade NAT (upper bound)"],
    ["169.254.0.1", "link-local"],
    ["169.254.169.254", "cloud metadata (AWS/GCP)"],
    ["172.16.0.1", "private 172.16-172.31"],
    ["172.31.255.255", "private 172.16-172.31 (upper bound)"],
    ["192.168.0.1", "private 192.168.x"],
    ["192.168.255.255", "private 192.168.x (upper bound)"],
    ["192.0.0.1", "reserved 192.0.0/24"],
    ["192.0.2.1", "documentation 192.0.2/24"],
    ["198.18.0.1", "network benchmarking"],
    ["198.19.255.255", "network benchmarking"],
    ["224.0.0.1", "multicast (224-239)"],
    ["239.255.255.255", "multicast (upper bound)"],
    ["240.0.0.1", "reserved (240-255)"],
    ["255.255.255.255", "broadcast"],
  ])("%s is private - %s", (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });
});

describe("isPrivateAddress - public IPv4 addresses", () => {
  it.each([
    "1.1.1.1",
    "8.8.8.8",
    "93.184.216.34",
    "151.101.1.69",
  ])("%s is public", (address) => {
    expect(isPrivateAddress(address)).toBe(false);
  });
});

describe("isPrivateAddress - private/loopback IPv6 addresses", () => {
  it.each([
    ["::", "unspecified address"],
    ["::1", "loopback"],
    ["fe80::1", "link-local fe80::/10"],
    ["fe80::abcd:1234:5678:9abc", "link-local"],
    ["feb0::1", "link-local (fe80-febf)"],
    ["fc00::1", "unique-local fc00::/7"],
    ["fd00::1234", "unique-local fc00::/7"],
    ["ff02::1", "multicast ff00::/8"],
    ["ff05::2", "multicast"],
    ["64:ff9b::192.0.2.1", "NAT64"],
    ["2001:db8::1", "documentation 2001:db8::/32"],
    ["::ffff:127.0.0.1", "IPv4-mapped loopback"],
    ["::ffff:192.168.1.1", "IPv4-mapped private"],
  ])("%s is private - %s", (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });
});

describe("isPrivateAddress - public IPv6 addresses", () => {
  it.each([
    "2606:4700:4700::1111",
    "2001:4860:4860::8888",
    "2a00:1450:4001:800::200e",
  ])("%s is public", (address) => {
    expect(isPrivateAddress(address)).toBe(false);
  });
});

describe("isPrivateAddress - malformed or invalid IP addresses", () => {
  it.each([
    "256.256.256.256",
    "192.168.1",
    "192.168.1.1.1",
    "192.168.1.a",
    "not-an-ip",
  ])("%s is treated as non-IP (net.isIP returns 0 -> false)", (address) => {
    expect(isPrivateAddress(address)).toBe(false);
  });
});

describe("assertPublicUrl - allows public hostname", () => {
  it("resolves for a well-known public hostname", async () => {
    await expect(assertPublicUrl("http://example.com")).resolves.toBeDefined();
  });
});

describe("assertPublicUrl - rejects hostname resolving to private IP", () => {
  it("rejects hostname resolving to 127.0.0.1", async () => {
    await expect(assertPublicUrl("http://evil.localhost")).rejects.toThrow(UnsafeUrlError);
  });
});

describe("fetchGuardedUrl - safe redirects", () => {
  it("follows redirects and validates every hop", async () => {
    const mockFetch = vi.fn()
      .mockResolvedValueOnce({
        status: 302,
        headers: new Map([["location", "http://example.com/step2"]]),
        body: { cancel: vi.fn().mockResolvedValue(undefined) },
      })
      .mockResolvedValueOnce({
        status: 200,
        headers: new Map(),
        body: { text: async () => "final response" },
      });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as any;

    try {
      const response = await fetchGuardedUrl("http://example.com/start");
      expect(response.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("fetchGuardedUrl - rejects redirect to private address", () => {
  it("rejects redirect from a public URL to localhost", async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      status: 302,
      headers: new Map([["location", "http://localhost/evil"]]),
      body: { cancel: vi.fn().mockResolvedValue(undefined) },
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as any;

    try {
      await expect(fetchGuardedUrl("http://example.com/start")).rejects.toThrow(UnsafeUrlError);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("fetchGuardedUrl - rejects excessive redirects", () => {
  it("rejects after exceeding maxRedirects", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 302,
      headers: new Map([["location", "http://example.com/loop"]]),
      body: { cancel: vi.fn().mockResolvedValue(undefined) },
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as any;

    try {
      await expect(fetchGuardedUrl("http://example.com/start", { maxRedirects: 2 }))
        .rejects.toThrow(/too many redirects/i);

      expect(mockFetch).toHaveBeenCalledTimes(3);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("fetchGuardedUrl - rejects redirect without Location header", () => {
  it("rejects redirect response missing a Location header", async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      status: 302,
      headers: new Map(),
      body: { cancel: vi.fn().mockResolvedValue(undefined) },
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as any;

    try {
      await expect(fetchGuardedUrl("http://example.com/start")).rejects.toThrow(/location header/i);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("fetchGuardedUrl - accepts non-redirect responses", () => {
  it("returns 200 response directly without following", async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      status: 200,
      headers: new Map(),
      body: { text: async () => "OK" },
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as any;

    try {
      const response = await fetchGuardedUrl("http://example.com/api");
      expect(response.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("returns 404 response directly (non-redirect)", async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      status: 404,
      headers: new Map(),
      body: { text: async () => "Not Found" },
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as any;

    try {
      const response = await fetchGuardedUrl("http://example.com/missing");
      expect(response.status).toBe(404);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
