import { afterEach, describe, expect, it, vi } from "vitest";
import { lazyPart, preloadScreens, UPDATED_MESSAGE } from "./lazyScreen";

const online = (on: boolean) => vi.stubGlobal("navigator", { onLine: on });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("lazyPart", () => {
  it("passes the loaded code straight through", async () => {
    const load = lazyPart(() => Promise.resolve({ ok: 1 }));
    await expect(load()).resolves.toEqual({ ok: 1 });
  });

  it("explains an update instead of showing the browser's error", async () => {
    online(true);
    const load = lazyPart(() => Promise.reject(new TypeError("Importing a module script failed.")));
    await expect(load()).rejects.toThrow(UPDATED_MESSAGE);
    await expect(load()).rejects.toMatchObject({ cause: expect.any(TypeError) }); // kept for error reports
  });

  it("keeps a real error from inside the code as it is", async () => {
    online(true);
    const err = new RangeError("bug");
    await expect(lazyPart(() => Promise.reject(err))()).rejects.toBe(err);
  });

  it("keeps the real error when there's no signal (it isn't an update)", async () => {
    online(false);
    const err = new TypeError("Load failed");
    const load = lazyPart(() => Promise.reject(err));
    await expect(load()).rejects.toBe(err);
  });

  it("is fetched in the background, including parts registered while preloading", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { setTimeout: globalThis.setTimeout });
    const late = vi.fn(() => Promise.resolve("late"));
    const early = vi.fn(() => {
      // A screen's own lazy parts register only once that screen's code has loaded.
      lazyPart(late);
      return Promise.resolve("early");
    });
    lazyPart(early);
    preloadScreens(10);
    expect(early).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10);
    expect(early).toHaveBeenCalledTimes(1);
    expect(late).toHaveBeenCalledTimes(1);
  });
});
