import { afterEach, describe, expect, it } from "vitest";
import { useCosmeticsUI } from "../src/store/cosmeticsUI";

afterEach(() => useCosmeticsUI.getState().setTab("avatar"));

describe("cosmeticsUI", () => {
  it("opens the shop on avatars", () => {
    expect(useCosmeticsUI.getState().tab).toBe("avatar");
  });

  it("opens it on the tab another place asked for", () => {
    useCosmeticsUI.getState().setTab("dice");
    expect(useCosmeticsUI.getState().tab).toBe("dice");
    useCosmeticsUI.getState().setTab("gems");
    expect(useCosmeticsUI.getState().tab).toBe("gems");
  });
});
