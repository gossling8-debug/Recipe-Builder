import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the browser's saved settings (these tests run without a browser).
const store = new Map<string, string>();
const fakeStorage = (m: Map<string, string>) => ({
  getItem: (k: string) => m.get(k) ?? null,
  setItem: (k: string, v: string) => void m.set(k, v),
  removeItem: (k: string) => void m.delete(k),
});
vi.stubGlobal("localStorage", fakeStorage(store));
const session = new Map<string, string>();
vi.stubGlobal("sessionStorage", fakeStorage(session));
import { cookbooksToOffer, knownInCookbooks, offerCookbooksOn, rememberInCookbooks, takeCookbookOffer } from "./cookbookHint";

const never = () => new Promise<string[]>(() => {});

describe("offering cookbooks after adding a recipe", () => {
  beforeEach(() => {
    store.clear();
    session.clear();
  });

  it("offers the cookbooks you're in, however long they take, and remembers that you're in some", async () => {
    vi.useFakeTimers();
    let answer: string[] | null | undefined;
    void cookbooksToOffer(() => new Promise<string[]>((r) => setTimeout(() => r(["Family"]), 30_000))).then((a) => (answer = a));
    await vi.advanceTimersByTimeAsync(29_999);
    expect(answer).toBeUndefined(); // still waiting: a slow connection doesn't skip the question
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toEqual(["Family"]);
    expect(knownInCookbooks()).toBe(true);
    vi.useRealTimers();
  });

  it("skips the question when you're in none, and remembers it", async () => {
    await expect(cookbooksToOffer(async () => [])).resolves.toBeNull();
    expect(knownInCookbooks()).toBe(false);
  });

  it("doesn't ask the server first when you were in none last time, but notices a new cookbook for next time", async () => {
    rememberInCookbooks(false);
    const load = vi.fn(never);
    await expect(cookbooksToOffer(load)).resolves.toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    await cookbooksToOffer(async () => ["Family"]);
    expect(knownInCookbooks()).toBe(true);
  });

  it("skips the question if the cookbooks can't load", async () => {
    await expect(cookbooksToOffer(() => Promise.reject(new Error("offline")))).resolves.toBeNull();
    expect(knownInCookbooks()).toBeNull(); // nothing learned
  });

  it("asks on the new recipe's page, once", () => {
    offerCookbooksOn("r1");
    expect(takeCookbookOffer("other")).toBe(false);
    expect(takeCookbookOffer("r1")).toBe(true);
    expect(takeCookbookOffer("r1")).toBe(false); // not again on the next visit
  });

  it("still asks if the page reloads on the way (e.g. picking up an update)", async () => {
    offerCookbooksOn("r2");
    vi.resetModules(); // a reload: the code starts fresh, the visit's storage stays
    const fresh = await import("./cookbookHint");
    expect(fresh.takeCookbookOffer("r2")).toBe(true);
    expect(fresh.takeCookbookOffer("r2")).toBe(false);
  });
});
