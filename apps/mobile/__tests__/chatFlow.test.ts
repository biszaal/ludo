/**
 * Chat-state transitions (pure reducer from src/lib/chat). The realtime
 * transport is exercised on-device; these tests pin the bookkeeping: caps,
 * unread counting, and per-sender bubble tracking.
 */

import { describe, expect, it } from "vitest";
import { applyChatEvent, markChatFailed, type ChatEvent } from "../src/lib/chat";
import { latestUnread } from "../src/lib/chatLayout";

type ChatState = Parameters<typeof applyChatEvent>[0];

const EMPTY: ChatState = { chat: [], chatSeq: 0, chatUnread: 0, latestBubbles: {}, userId: "me" };

function run(st: ChatState, events: Array<Omit<ChatEvent, "id" | "at">>): ChatState {
  let cur = st;
  for (const ev of events) cur = { ...cur, ...applyChatEvent(cur, ev) };
  return cur;
}

describe("applyChatEvent", () => {
  it("appends events and bumps the sequence", () => {
    const st = run(EMPTY, [
      { kind: "text", value: "hi", fromUserId: "them" },
      { kind: "reaction", value: "🔥", fromUserId: "them" },
    ]);
    expect(st.chat.map((e) => e.value)).toEqual(["hi", "🔥"]);
    expect(st.chatSeq).toBe(2);
  });

  it("counts unread only for remote text (not own sends, not reactions)", () => {
    const st = run(EMPTY, [
      { kind: "text", value: "own", fromUserId: "me" },
      { kind: "text", value: "remote", fromUserId: "them" },
      { kind: "reaction", value: "😂", fromUserId: "them" },
    ]);
    expect(st.chatUnread).toBe(1);
  });

  it("tracks the latest bubble per sender with its seq (bubble retrigger key)", () => {
    const st = run(EMPTY, [
      { kind: "reaction", value: "😂", fromUserId: "a" },
      { kind: "reaction", value: "😭", fromUserId: "b" },
      { kind: "reaction", value: "🎉", fromUserId: "a" },
    ]);
    expect(st.latestBubbles["a"]).toMatchObject({ value: "🎉", kind: "reaction", seq: 3 });
    expect(st.latestBubbles["b"]).toMatchObject({ value: "😭", kind: "reaction", seq: 2 });
  });

  it("text messages also pop as bubbles, replacing the sender's prior reaction", () => {
    const st = run(EMPTY, [
      { kind: "reaction", value: "🔥", fromUserId: "a" },
      { kind: "text", value: "Nice move!", fromUserId: "a" },
    ]);
    expect(st.latestBubbles["a"]).toMatchObject({ value: "Nice move!", kind: "text", seq: 2 });
  });

  it("says when a bubble was said, so a screen that opens later does not say it again", () => {
    const before = Date.now();
    const st = run(EMPTY, [{ kind: "text", value: "Ready?", fromUserId: "a" }]);
    expect(st.latestBubbles["a"]!.at).toBeGreaterThanOrEqual(before);
    expect(st.latestBubbles["a"]!.at).toBe(st.chat[0]!.at);
  });

  const texts = (n: number) =>
    Array.from({ length: n }, (_u, i) => ({ kind: "text" as const, value: `m${i}`, fromUserId: "them" }));
  const emoji = (n: number) =>
    Array.from({ length: n }, () => ({ kind: "reaction" as const, value: "laugh", fromUserId: "them" }));
  const textsIn = (st: ChatState) => st.chat.filter((e) => e.kind === "text").map((e) => e.value);

  it("keeps the messages however many emoji are sent after them", () => {
    // A real four-player game sent over 700 chat events in half an hour, most
    // of them emoji, and every message older than a few minutes was gone.
    const st = run(EMPTY, [...texts(3), ...emoji(700)]);
    expect(textsIn(st)).toEqual(["m0", "m1", "m2"]);
  });

  it("still has the unread message to show after a burst of emoji", () => {
    const st = run(EMPTY, [...texts(1), ...emoji(60)]);
    expect(latestUnread(st.chat, "me", st.chatUnread)?.value).toBe("m0");
  });

  it("holds only the newest emoji, last, where its sound is read from", () => {
    const st = run(EMPTY, [...texts(1), ...emoji(5)]);
    expect(st.chat.map((e) => e.kind)).toEqual(["text", "reaction"]);
  });

  it("keeps the newest 300 messages, and an emoji costs none of them", () => {
    const full = run(EMPTY, texts(305));
    expect(textsIn(full)).toHaveLength(300);
    expect(textsIn(full)[0]).toBe("m5");
    expect(full.chatSeq).toBe(305);
    expect(textsIn(run(full, emoji(1)))).toHaveLength(300);
  });

  it("does not count what arrives while the chat is open: it is being read", () => {
    const st = run({ ...EMPTY, chatOpen: true }, [{ kind: "text", value: "remote", fromUserId: "them" }]);
    expect(st.chatUnread).toBe(0);
    expect(st.chat).toHaveLength(1);
  });

  it("clears the unread count when the player answers, by text or by emoji", () => {
    const waiting = run(EMPTY, [{ kind: "text", value: "hi", fromUserId: "them" }]);
    expect(waiting.chatUnread).toBe(1);
    expect(run(waiting, [{ kind: "reaction", value: "laugh", fromUserId: "me" }]).chatUnread).toBe(0);
    expect(run(waiting, [{ kind: "text", value: "GG", fromUserId: "me" }]).chatUnread).toBe(0);
  });
});

describe("messages that did not send", () => {
  it("marks only the message that failed", () => {
    const st = run(EMPTY, [
      { kind: "text", value: "one", fromUserId: "me" },
      { kind: "text", value: "two", fromUserId: "me" },
    ]);
    const chat = markChatFailed(st.chat, st.chat[0]!.id);
    expect(chat.map((e) => !!e.failed)).toEqual([true, false]);
  });

  it("leaves the list alone, by identity, when the message is gone", () => {
    const st = run(EMPTY, [{ kind: "text", value: "one", fromUserId: "me" }]);
    expect(markChatFailed(st.chat, "nope")).toBe(st.chat);
  });
});
