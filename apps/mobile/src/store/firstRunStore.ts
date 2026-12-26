/**
 * The persisted first-run steps (lib/firstRun.ts holds the rules). Kept on the
 * phone so a restart continues the same run, and so steps taken without a
 * connection are sent when there is one.
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { kvStorage } from "../lib/storage";
import { NOT_STARTED, type FirstRun } from "../lib/firstRun";

interface FirstRunState {
  run: FirstRun;
}

export const useFirstRun = create<FirstRunState>()(
  persist((): FirstRunState => ({ run: NOT_STARTED }), {
    name: "ludo-first-run",
    version: 1,
    storage: createJSONStorage(kvStorage),
  }),
);
