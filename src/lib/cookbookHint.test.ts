import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// A stand-in for the browser's saved settings (these tests run without a browser).
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});
import { cookbooksToOffer, knownInCookbooks, PROMPT_WAIT_MS, rememberInCookbooks } from "./cookbookHint";

const never = () => new Promise<string[]>(() => {});

describe("offering cookbooks after adding a recipe", () => {
  beforeEach(() => localStorage.removeItem("recipe-builder.inCookbooks"));
  afterEach(() => vi.useRealTimers());

  it("offers the cookbooks you're in, and remembers that you're in some", async () => {
    await expect(cookbooksToOffer(async () => ["Family"])).resolves.toEqual(["Family"]);
    expect(knownInCookbooks()).toBe(true);
  });

  it("skips the question when you're in none, and remembers it", async () => {
    await expect(cookbooksToOffer(async () => [])).resolves.toBeNull();
    expect(knownInCookbooks()).toBe(false);
  });

  it("goes straight to the recipe when you were in none last time, still checking in the background", async () => {
    vi.useFakeTimers();
    rememberInCookbooks(false);
    const load = vi.fn(never);
    let answer: string[] | null | undefined;
    void cookbooksToOffer(load).then((r) => (answer = r));
    await vi.advanceTimersByTimeAsync(0); // no time passes: no waiting on the server
    expect(answer).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
    // Joined one since: noticed for next time.
    await cookbooksToOffer(async () => ["Family"]);
    expect(knownInCookbooks()).toBe(true);
  });

  it("waits at most a few seconds for a slow connection", async () => {
    vi.useFakeTimers();
    let answer: string[] | null | undefined;
    void cookbooksToOffer(never).then((r) => (answer = r));
    await vi.advanceTimersByTimeAsync(PROMPT_WAIT_MS - 1);
    expect(answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBeNull();
  });

  it("skips the question if the cookbooks can't load", async () => {
    await expect(cookbooksToOffer(() => Promise.reject(new Error("offline")))).resolves.toBeNull();
    expect(knownInCookbooks()).toBeNull(); // nothing learned
  });
});
