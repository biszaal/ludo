/**
 * Where this Android install came from: the Play install referrer, sent once.
 *
 * The website puts `utm_*` fields and, for a friend's link, a `friend` code in
 * the Play link; Play hands them back here on the first launch. The server
 * keeps only those fields, and a friend code records the referral the same way
 * typing it in "Add a friend" would. iOS has no install referrer, so it sends
 * nothing.
 *
 * Pure apart from what is passed in; the native wiring is in installReport.
 */

export const INSTALL_SENT_KEY = "ludo-install-source-sent";

export interface KeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface InstallDeps {
  platform: string;
  /** Play's install referrer string. Rejects when the Play service is unavailable. */
  readReferrer: () => Promise<string>;
  send: (platform: string, referrer: string) => Promise<unknown>;
  store: KeyValue;
}

/** True when this call sent the report. A failure is retried on the next launch. */
export async function reportInstallOnce(deps: InstallDeps): Promise<boolean> {
  if (deps.platform !== "android") return false;
  try {
    if ((await deps.store.getItem(INSTALL_SENT_KEY)) === "1") return false;
    const referrer = await deps.readReferrer();
    await deps.send("android", (referrer ?? "").slice(0, 500));
    await deps.store.setItem(INSTALL_SENT_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export const INSTALL_ROOM_KEY = "ludo-install-room-checked";

/**
 * The room a new player was invited to, from Play's install referrer. The
 * website's room link (biszaaltech.com/games/ludo?room=CODE) sends a player
 * without the app to Play with `room=CODE` in the referrer, so the app can
 * take them straight into that room on its first launch instead of leaving
 * them to find "Friends room" and type the code. Null for anything else.
 */
export function roomFromReferrer(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  try {
    const params = new URLSearchParams(referrer);
    if (params.getAll("room").length !== 1) return null;
    const code = (params.get("room") ?? "").toUpperCase();
    return /^[A-Z0-9]{4}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

export interface RoomDeps {
  platform: string;
  readReferrer: () => Promise<string>;
  join: (code: string) => Promise<void>;
  store: KeyValue;
}

/**
 * Join the invited room once, on the first launch after install. Marked as
 * done BEFORE joining, so a crash or a slow join can never send the player
 * back into a room on a later launch (a room lives two hours; days later the
 * code could belong to strangers). True when a join was attempted.
 */
export async function joinInstallRoomOnce(deps: RoomDeps): Promise<boolean> {
  if (deps.platform !== "android") return false;
  try {
    if ((await deps.store.getItem(INSTALL_ROOM_KEY)) === "1") return false;
    const referrer = await deps.readReferrer();
    await deps.store.setItem(INSTALL_ROOM_KEY, "1");
    const code = roomFromReferrer(referrer);
    if (!code) return false;
    await deps.join(code);
    return true;
  } catch {
    return false;
  }
}
