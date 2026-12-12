import { describe, expect, it } from "vitest";

import { messageText } from "../../../client/lib/api.ts";

const raw = '{"text": "hi"}';

describe("Property 1: Bug Condition - JSON-like user message is not parsed (bug 1.20)", () => {
  it("messageText(raw, 'user') returns the literal string written by the user", () => {
    expect(messageText(raw, "user")).toBe(raw);
  });

  it("user-role JSON-looking messages render verbatim rather than extracting .text", () => {
    const result = messageText(raw, "user");
    expect(result).not.toBe("hi");
  });
});
