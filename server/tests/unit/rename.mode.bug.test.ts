import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/repositories/conversation.repository.js", () => ({
  conversationRepository: {
    updateTitleOwned: vi.fn(),
    findOwned: vi.fn(),
    findOwnedWithMessages: vi.fn(),
    updateTitle: vi.fn(),
    appendMessage: vi.fn(),
    listMessages: vi.fn(),
    countMessages: vi.fn(),
  },
}));

import { conversationRepository } from "../../src/repositories/conversation.repository.js";
import { conversationService } from "../../src/services/conversation.service.js";

const updatedRow = {
  id: "conv-1",
  userId: "user-1",
  mode: "plan",
  title: "New title",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-02-01T00:00:00.000Z"),
};

beforeEach(() => {
  vi.mocked(conversationRepository.updateTitleOwned).mockResolvedValue(1);
  vi.mocked(conversationRepository.findOwned).mockResolvedValue(updatedRow as never);

  vi.mocked(conversationRepository.findOwnedWithMessages).mockResolvedValue(null);
});

describe("Property 1: Bug Condition - rename returns real ConversationView instead of empty mode or boolean (bug 1.10)", () => {
  it("renameOwned returns a real ConversationView with plan or agent mode", async () => {
    const result = await conversationService.renameOwned("conv-1", "user-1", "New title");

    expect(result).not.toBeNull();
    expect(typeof result).toBe("object");
    const mode = (result as { mode?: string }).mode;
    expect(["plan", "agent"]).toContain(mode);
    expect(mode).not.toBe("");
  });

  it("returns null (mapped to 404) when the row disappears after update rather than fabricating an empty mode", async () => {
    vi.mocked(conversationRepository.findOwned).mockResolvedValue(null as never);
    const result = await conversationService.renameOwned("conv-1", "user-1", "New title");

    expect(result).toBeNull();
  });
});
