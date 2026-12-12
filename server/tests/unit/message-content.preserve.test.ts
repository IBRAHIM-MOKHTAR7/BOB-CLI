import { describe, expect, it } from "vitest";
import {
  contentToText,
  parseStoredContent,
  serializeContent,
  type MessageContent,
} from "../../src/lib/message-content.js";

describe("Property 2: Preservation - plain text round-trips verbatim", () => {
  it.each([
    "hello world",
    "",
    "  padded text  ",
    "123",
    "null",
    "true",
    '{"partial json',
    "select * from users",
  ])("%j returns unchanged after serialize -> parse -> contentToText", (plain) => {
    const roundTripped = contentToText(
      parseStoredContent(serializeContent(plain as MessageContent))
    );
    expect(roundTripped).toBe(plain);
  });
});

describe("Property 2: Preservation - structured values round-trip deep-equal", () => {
  const toolPayload = [
    { type: "tool-call", toolCallId: "t1", toolName: "terminal", input: { command: "npm test" } },
    { type: "tool-result", toolCallId: "t1", output: { exitCode: 0 } },
  ];

  const structuredCases: Array<[string, MessageContent]> = [
    ["simple object", { text: "hi" }],
    ["nested object", { a: 1, nested: { b: [1, 2, 3], flag: true } }],
    ["tool payload", toolPayload],
    ["number array", [1, 2, 3]],
  ];

  it.each(structuredCases)(
    "%s returns deep-equal after serialize -> parse",
    (_label, value) => {
      expect(parseStoredContent(serializeContent(value))).toEqual(value);
    }
  );

  it.each(structuredCases)(
    "%s returns equivalent JSON string via contentToText",
    (_label, value) => {
      const text = contentToText(parseStoredContent(serializeContent(value)));
      expect(text).toBe(JSON.stringify(value));

      expect(JSON.parse(text)).toEqual(value);
    }
  );
});

describe("Property 2: Preservation - JSON-like text stays semantically equivalent", () => {
  it.each([
    '{"text": "hi"}',
    '{"a": 1, "b": {"c": [true, null]}}',
    "[1, 2, 3]",
  ])("%j returns semantically equivalent text after round-trip", (jsonText) => {
    const roundTripped = contentToText(
      parseStoredContent(serializeContent(jsonText as MessageContent))
    );
    expect(JSON.parse(roundTripped)).toEqual(JSON.parse(jsonText));
  });

  it("text parsing to a JSON primitive or invalid object stays literal text", () => {
    expect(parseStoredContent("123")).toBe("123");
    expect(parseStoredContent("{not json}")).toBe("{not json}");
  });
});
