import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

/** Runs public/sw.js with a pretend browser and returns what it answers for one request. */
async function answer(network: () => Promise<Response>, saved: Record<string, string>, url = "https://cardamix.com/assets/Scanner-OLD.js", mode?: "navigate") {
  const handlers: Record<string, (e: unknown) => void> = {};
  const store = new Map(Object.entries(saved));
  const caches = {
    match: async (req: Request | string) => {
      const body = store.get(typeof req === "string" ? req : req.url);
      return body === undefined ? undefined : new Response(body);
    },
    open: async () => ({ put: async (req: Request, res: Response) => void store.set(req.url, await res.text()) }),
  };
  const self = { location: { origin: "https://cardamix.com" }, addEventListener: (t: string, h: (e: unknown) => void) => (handlers[t] = h) };
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch: network, URL, Response });
  let reply: Promise<Response> | undefined;
  const request = new Request(url);
  if (mode) Object.defineProperty(request, "mode", { value: mode });
  handlers.fetch({ request, respondWith: (r: Promise<Response>) => (reply = r) });
  const res = await reply!;
  await new Promise((r) => setTimeout(r, 0)); // let any save finish
  return Object.assign(res, { saved: store });
}

describe("offline helper (service worker)", () => {
  it("serves the saved copy of a file an update removed from the server", async () => {
    const res = await answer(async () => new Response("Not found", { status: 404 }), { "https://cardamix.com/assets/Scanner-OLD.js": "old code" });
    expect(await res.text()).toBe("old code");
  });

  it("passes the server's answer through when there's no saved copy", async () => {
    const res = await answer(async () => new Response("Not found", { status: 404 }), {});
    expect(res.status).toBe(404);
  });

  it("still prefers the network when the file is there", async () => {
    const res = await answer(async () => new Response("new code"), { "https://cardamix.com/assets/Scanner-OLD.js": "old code" });
    expect(await res.text()).toBe("new code");
  });

  it("passes server errors and pages through as they are (only a missing file uses the saved copy)", async () => {
    const saved = { "https://cardamix.com/assets/Scanner-OLD.js": "old code", "https://cardamix.com/": "old page" };
    expect((await answer(async () => new Response("down", { status: 500 }), saved)).status).toBe(500);
    expect((await answer(async () => new Response("Not found", { status: 404 }), saved, "https://cardamix.com/", "navigate")).status).toBe(404);
  });

  it("doesn't keep requests with a query (the update check is never the same twice)", async () => {
    const res = await answer(async () => new Response("{}"), {}, "https://cardamix.com/version.json?t=123");
    expect(res.saved.has("https://cardamix.com/version.json?t=123")).toBe(false);
    const asset = await answer(async () => new Response("code"), {});
    expect(asset.saved.get("https://cardamix.com/assets/Scanner-OLD.js")).toBe("code");
  });

  it("uses the saved copy with no signal", async () => {
    const res = await answer(() => Promise.reject(new TypeError("offline")), { "https://cardamix.com/assets/Scanner-OLD.js": "old code" });
    expect(await res.text()).toBe("old code");
  });
});
