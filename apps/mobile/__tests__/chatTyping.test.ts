import { describe, expect, it } from "vitest";
import {
  acceptTypingPayload,
  clearTyping,
  markTyping,
  pruneTyping,
  TYPING_TTL_MS,
} from "../src/lib/chat";

const trust = { seatedUserIds: ["alice", "bob", "carol"], selfUserId: "alice", mutedUserIds: ["carol"] };

describe("acceptTypingPayload", () => {
  it("accepts another seated player", () => {
    expect(acceptTypingPayload({ kind: "typing", fromUserId: "bob" }, trust)).toBe("bob");
  });
  it("drops ourselves, strangers, blocked players and junk", () => {
    expect(acceptTypingPayload({ kind: "typing", fromUserId: "alice" }, trust)).toBeNull();
    expect(acceptTypingPayload({ kind: "typing", fromUserId: "mallory" }, trust)).toBeNull();
    expect(acceptTypingPayload({ kind: "typing", fromUserId: "carol" }, trust)).toBeNull();
    expect(acceptTypingPayload({ kind: "text", fromUserId: "bob" }, trust)).toBeNull();
    expect(acceptTypingPayload(null, trust)).toBeNull();
    expect(acceptTypingPayload({ kind: "typing", fromUserId: 3 }, trust)).toBeNull();
  });
});

describe("typing map", () => {
  it("expires after the TTL", () => {
    const m = markTyping({}, "bob", 1000);
    expect(pruneTyping(m, 1000 + TYPING_TTL_MS - 1)).toBe(m);
    expect(pruneTyping(m, 1000 + TYPING_TTL_MS)).toEqual({});
  });
  it("a fresh signal extends the window", () => {
    const m = markTyping(markTyping({}, "bob", 1000), "bob", 3000);
    expect(m.bob).toBe(3000 + TYPING_TTL_MS);
  });
  it("clearing an absent user returns the same object", () => {
    const m = markTyping({}, "bob", 0);
    expect(clearTyping(m, "zed")).toBe(m);
    expect(clearTyping(m, "bob")).toEqual({});
  });
});
