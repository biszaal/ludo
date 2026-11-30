import { describe, expect, it, vi } from "vitest";
import { INSTALL_ROOM_KEY, INSTALL_SENT_KEY, joinInstallRoomOnce, reportInstallOnce, roomFromReferrer } from "../src/lib/installSource";

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

describe("reportInstallOnce", () => {
  it("sends the Android referrer once, then marks it sent", async () => {
    const store = memory();
    const send = vi.fn(async () => ({ recorded: true }));
    const deps = { platform: "android", readReferrer: async () => "utm_source=invite&friend=K7PXQ2", send, store };
    expect(await reportInstallOnce(deps)).toBe(true);
    expect(send).toHaveBeenCalledWith("android", "utm_source=invite&friend=K7PXQ2");
    expect(store.data.get(INSTALL_SENT_KEY)).toBe("1");
    expect(await reportInstallOnce(deps)).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("retries on the next launch when the send fails", async () => {
    const store = memory();
    const send = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(await reportInstallOnce({ platform: "android", readReferrer: async () => "", send, store })).toBe(false);
    expect(store.data.has(INSTALL_SENT_KEY)).toBe(false);
  });

  it("retries when the Play referrer service is unavailable", async () => {
    const store = memory();
    const send = vi.fn(async () => ({}));
    const readReferrer = async () => {
      throw new Error("SERVICE_UNAVAILABLE");
    };
    expect(await reportInstallOnce({ platform: "android", readReferrer, send, store })).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it("does nothing on iOS", async () => {
    const send = vi.fn(async () => ({}));
    expect(await reportInstallOnce({ platform: "ios", readReferrer: async () => "", send, store: memory() })).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("roomFromReferrer", () => {
  it("reads the room the website put in the Play referrer", () => {
    expect(roomFromReferrer("utm_source=invite&utm_medium=room&room=k7px")).toBe("K7PX");
  });

  it("ignores anything that isn't exactly one valid room code", () => {
    expect(roomFromReferrer("utm_source=invite&utm_medium=friend&friend=K7PXQ2")).toBeNull();
    expect(roomFromReferrer("room=K7P")).toBeNull();
    expect(roomFromReferrer("room=K7P!")).toBeNull();
    expect(roomFromReferrer("room=AAAA&room=BBBB")).toBeNull();
    expect(roomFromReferrer("")).toBeNull();
    expect(roomFromReferrer(null)).toBeNull();
  });
});

describe("joinInstallRoomOnce", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => void m.set(k, v), m };
  };

  it("joins the invited room on the first Android launch, and never again", async () => {
    const store = memory();
    const join = vi.fn(async () => {});
    const deps = { platform: "android", readReferrer: async () => "utm_medium=room&room=K7PX", join, store };
    expect(await joinInstallRoomOnce(deps)).toBe(true);
    expect(join).toHaveBeenCalledWith("K7PX");
    expect(store.m.get(INSTALL_ROOM_KEY)).toBe("1");
    expect(await joinInstallRoomOnce(deps)).toBe(false);
    expect(join).toHaveBeenCalledTimes(1);
  });

  it("marks the check done even when the join fails, so a stale code is never retried", async () => {
    const store = memory();
    const join = vi.fn(async () => {
      throw new Error("room not found");
    });
    const deps = { platform: "android", readReferrer: async () => "room=K7PX", join, store };
    expect(await joinInstallRoomOnce(deps)).toBe(false);
    expect(store.m.get(INSTALL_ROOM_KEY)).toBe("1");
  });

  it("does nothing on iOS, or without a room in the referrer", async () => {
    const join = vi.fn(async () => {});
    expect(await joinInstallRoomOnce({ platform: "ios", readReferrer: async () => "room=K7PX", join, store: memory() })).toBe(false);
    expect(await joinInstallRoomOnce({ platform: "android", readReferrer: async () => "utm_source=google", join, store: memory() })).toBe(false);
    expect(join).not.toHaveBeenCalled();
  });
});
