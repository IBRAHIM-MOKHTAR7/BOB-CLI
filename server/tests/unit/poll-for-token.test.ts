import { describe, expect, it } from "vitest";
import { pollForToken } from "../../src/cli/commands/auth/login";

function makeClient(behavior: () => Promise<any>) {
  return {
    device: { token: () => behavior() },
  };
}

describe("pollForToken bounded deadline (Bug_Condition 1.7 / Req 2.7)", () => {
  it("rejects with expired_token when the server keeps answering authorization_pending", async () => {
    const client = makeClient(async () => ({
      data: null,
      error: { error: "authorization_pending" },
    }));

    const startedAt = Date.now();
    await expect(
      pollForToken(client, "device-code", "client-id", 0.1, 2)
    ).rejects.toThrow(/expired_token/);

    const elapsed = Date.now() - startedAt;
    expect(elapsed).toBeGreaterThanOrEqual(1500);
    expect(elapsed).toBeLessThan(8000);
  });

  it("rejects with expired_token on a 200 response with neither token nor error", async () => {

    const client = makeClient(async () => ({ data: {}, error: null }));

    await expect(
      pollForToken(client, "device-code", "client-id", 0.1, 2)
    ).rejects.toThrow(/expired_token/);
  });

  it("resolves with the token when authorization completes within the deadline", async () => {
    let calls = 0;
    const client = makeClient(async () => {
      calls += 1;
      if (calls < 3) {
        return { data: null, error: { error: "authorization_pending" } };
      }
      return {
        data: { access_token: "tok-123", token_type: "Bearer" },
        error: null,
      };
    });

    const token = await pollForToken(client, "device-code", "client-id", 0.1, 30);
    expect((token as any).access_token).toBe("tok-123");
    expect(calls).toBe(3);
  });

  it("rejects immediately when expires_in is smaller than the polling interval", async () => {
    const client = makeClient(async () => ({
      data: null,
      error: { error: "authorization_pending" },
    }));

    await expect(
      pollForToken(client, "device-code", "client-id", 1, 0.5)
    ).rejects.toThrow(/expired_token/);
  });

  it("propagates access_denied as a rejection instead of exiting the process", async () => {
    const client = makeClient(async () => ({
      data: null,
      error: { error: "access_denied" },
    }));

    await expect(
      pollForToken(client, "device-code", "client-id", 0.1, 30)
    ).rejects.toThrow(/access_denied/);
  });
});
