import { beforeEach, describe, expect, it, vi } from "vitest";

// The drawing library and its threads are native: stood in for here, so that what
// is tested is only when the wheel's program is built and who is told about it.
const drawn = vi.fn();
const played = vi.fn();
let jobs: (() => void)[] = [];
let broken: "" | "program" | "thread" | "drawing" = "";
vi.mock("@shopify/react-native-skia", () => {
  const surface = {
    getCanvas: () => ({ scale: () => {}, drawPaint: drawn, drawPicture: played }),
    flush: () => {},
    makeImageSnapshot: () => ({ readPixels: () => {}, makeShaderOptions: () => ({}) }),
  };
  return {
    BlendMode: { Plus: 12 },
    FilterMode: { Linear: 1 },
    MipmapMode: { None: 0 },
    TileMode: { Decal: 3 },
    Skia: {
      RuntimeEffect: { Make: () => (broken === "program" ? null : { makeShaderWithChildren: () => ({}) }) },
      Surface: {
        Make: () => surface,
        MakeOffscreen: () => {
          if (broken === "drawing") throw new Error("no surface");
          return surface;
        },
      },
      Paint: () => ({ setBlendMode: () => {}, setShader: () => {} }),
    },
  };
});
vi.mock("react-native-worklets", () => ({
  createWorkletRuntime: () => {
    if (broken === "thread") throw new Error("no thread");
    return {};
  },
  scheduleOnRuntime: (_: unknown, job: () => void) => jobs.push(job),
  scheduleOnRN: (job: () => void) => job(),
}));

const fresh = async () => {
  vi.resetModules();
  return import("../src/render/wheelReady");
};
const runJobs = () => {
  // Nothing may get out of these: on a phone there is nobody there to catch it.
  for (const job of jobs.splice(0)) job();
};

beforeEach(() => {
  drawn.mockClear();
  played.mockClear();
  jobs = [];
  broken = "";
});

describe("building the wheel's program ahead of time", () => {
  it("builds it once on the other thread, however often it is asked", async () => {
    const wheel = await fresh();
    const told = [vi.fn(), vi.fn()];
    wheel.prepareWheel(1.5);
    wheel.prepareWheel(1.5, told[0]);
    wheel.prepareWheel(1.5, told[1]);
    expect(wheel.wheelIsReady()).toBe(false);
    expect(drawn).not.toHaveBeenCalled();
    expect(jobs).toHaveLength(1);
    runJobs();
    expect(drawn).toHaveBeenCalled();
    expect(wheel.wheelIsReady()).toBe(true);
    for (const call of told) expect(call).toHaveBeenCalledTimes(1);
  });

  it("draws the window's other drawings on that thread, once it is there", async () => {
    const wheel = await fresh();
    wheel.drawAhead([{} as never], 100, 40, 1.5);
    expect(jobs).toHaveLength(0);
    wheel.prepareWheel(1.5);
    runJobs();
    wheel.drawAhead([{} as never, {} as never], 100, 40, 1.5);
    expect(played).not.toHaveBeenCalled();
    runJobs();
    expect(played).toHaveBeenCalledTimes(2);
  });

  it("answers at once when it is already built", async () => {
    const wheel = await fresh();
    wheel.prepareWheel(1.5);
    runJobs();
    const told = vi.fn();
    wheel.prepareWheel(1.5, told);
    expect(told).toHaveBeenCalledTimes(1);
    expect(jobs).toHaveLength(0);
  });

  // The wheel waits for this answer before it shows its face.
  it.each(["program", "thread", "drawing"] as const)("still answers when the %s fails", async (what) => {
    broken = what;
    const wheel = await fresh();
    const told = vi.fn();
    wheel.prepareWheel(1.5, told);
    runJobs();
    expect(told).toHaveBeenCalledTimes(1);
    expect(wheel.wheelIsReady()).toBe(true);
  });
});
