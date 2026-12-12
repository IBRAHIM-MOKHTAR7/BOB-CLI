import { describe, expect, it } from "vitest";
import {
  contentToText,
  parseStoredContent,
  serializeContent,
  toModelMessages,
  type MessageContent,
} from "../../src/lib/message-content.js";

describe("serializeContent - strings are stored as-is", () => {
  it.each([
    "hello world",
    "",
    "  padded text  ",
    "123",
    "null",
    "true",
    '{"partial json',
    "select * from users",
  ])("%j returns as-is", (plain) => {
    expect(serializeContent(plain)).toBe(plain);
  });
});

describe("serializeContent - objects and arrays are serialized to JSON", () => {
  it.each([
    [{ text: "hi" }, '{"text":"hi"}'],
    [{ a: 1, b: 2 }, '{"a":1,"b":2}'],
    [[1, 2, 3], "[1,2,3]"],
    [{ nested: { value: true } }, '{"nested":{"value":true}}'],
  ] as Array<[MessageContent, string]>)("%j -> %s", (value, expected) => {
    expect(serializeContent(value)).toBe(expected);
  });
});

describe("parseStoredContent - unstructured strings return verbatim", () => {
  it.each([
    "hello world",
    "",
    "  padded text  ",
    "123",
    "null",
    "true",
    '{"partial json',
    "select * from users",
  ])("%j returns as-is", (plain) => {
    expect(parseStoredContent(plain)).toBe(plain);
  });
});

describe("parseStoredContent - JSON-like strings parse into objects/arrays", () => {
  it.each([
    ['{"text":"hi"}', { text: "hi" }],
    ['{"a":1,"b":2}', { a: 1, b: 2 }],
    ["[1,2,3]", [1, 2, 3]],
    ['{"nested":{"value":true}}', { nested: { value: true } }],
  ] as Array<[string, MessageContent]>)("%j -> %j", (stored, expected) => {
    expect(parseStoredContent(stored)).toEqual(expected);
  });
});

describe("parseStoredContent - rejects JSON primitives (number/boolean/null)", () => {
  it.each([
    ["123", "123"],
    ["true", "true"],
    ["false", "false"],
    ["null", "null"],
  ] as const)("%j returns as literal string", (stored, expected) => {
    expect(parseStoredContent(stored)).toBe(expected);
  });
});

describe("parseStoredContent - invalid JSON strings return verbatim", () => {
  it.each([
    "{not json}",
    "[broken",
    '{"unclosed": "value',
    "just text",
  ])("%j returns as string (parse failed)", (stored) => {
    expect(parseStoredContent(stored)).toBe(stored);
  });
});

describe("contentToText - strings return as-is", () => {
  it.each([
    "hello world",
    "",
    "unicode sample text",
    "123",
    "null",
  ])("%j returns as-is", (text) => {
    expect(contentToText(text)).toBe(text);
  });
});

describe("contentToText - objects and arrays convert to JSON", () => {
  it.each([
    [{ text: "hi" }, '{"text":"hi"}'],
    [{ a: 1, b: 2 }, '{"a":1,"b":2}'],
    [[1, 2, 3], "[1,2,3]"],
    [{ nested: { value: true } }, '{"nested":{"value":true}}'],
  ] as Array<[MessageContent, string]>)("%j -> %s", (value, expected) => {
    expect(contentToText(value)).toBe(expected);
  });
});

describe("full storage round-trip - plain strings", () => {
  it.each([
    "hello world",
    "",
    "  padded text  ",
    "123",
    "null",
    "true",
    '{"partial json',
  ])("%j returns unchanged after round-trip", (plain) => {
    const roundTripped = contentToText(
      parseStoredContent(serializeContent(plain as MessageContent))
    );
    expect(roundTripped).toBe(plain);
  });
});

describe("full storage round-trip - structured values", () => {
  const structuredCases: Array<[string, MessageContent]> = [
    ["simple object", { text: "hi" }],
    ["nested object", { a: 1, nested: { b: [1, 2, 3], flag: true } }],
    ["number array", [1, 2, 3]],
    ["object array", [{ id: 1 }, { id: 2 }]],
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

describe("full storage round-trip - JSON-like strings", () => {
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
});

describe("toModelMessages - filters supported roles", () => {
  it("accepts only user, assistant, and system", () => {
    const messages = [
      { role: "user", content: "hello" },
      { role: "assistant", content: "hi" },
      { role: "system", content: "system prompt" },
      { role: "tool", content: { output: "data" } },
    ];
    const result = toModelMessages(messages);
    expect(result).toHaveLength(3);
    expect(result.map((m) => m.role)).toEqual(["user", "assistant", "system"]);
  });

  it("silently drops messages with unsupported roles", () => {
    const messages = [
      { role: "tool", content: "tool output" },
      { role: "unknown", content: "unknown" },
    ];
    const result = toModelMessages(messages);
    expect(result).toHaveLength(0);
  });
});

describe("toModelMessages - converts content to string", () => {
  it("passes plain string through as-is", () => {
    const messages = [{ role: "user", content: "hello world" }];
    const result = toModelMessages(messages);
    expect(result[0]?.content).toBe("hello world");
  });

  it("converts objects to JSON", () => {
    const messages = [{ role: "user", content: { text: "hi" } }];
    const result = toModelMessages(messages);
    expect(result[0]?.content).toBe('{"text":"hi"}');
  });

  it("converts arrays to JSON", () => {
    const messages = [{ role: "assistant", content: [1, 2, 3] }];
    const result = toModelMessages(messages);
    expect(result[0]?.content).toBe("[1,2,3]");
  });
});

describe("toModelMessages - edge cases", () => {
  it("accepts empty array and returns empty array", () => {
    expect(toModelMessages([])).toEqual([]);
  });

  it("preserves message order", () => {
    const messages = [
      { role: "user", content: "first" },
      { role: "assistant", content: "second" },
      { role: "user", content: "third" },
    ];
    const result = toModelMessages(messages);
    expect(result).toHaveLength(3);
    expect(result[0]?.content).toBe("first");
    expect(result[1]?.content).toBe("second");
    expect(result[2]?.content).toBe("third");
  });
});
