import { afterEach, describe, expect, it, vi } from "vitest";

// 29/12: the catalog (10,000+ products, ~3 MB) was downloaded again on every app open. Now the phone keeps it.
const store = new Map<string, unknown>();
vi.mock("./keepOnPhone", () => ({
  readKept: async (k: string) => (store.get(k) as never) ?? null,
  writeKept: async (k: string, v: unknown) => void store.set(k, v),
  forgetKept: async () => store.clear(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const products = [{ id: "gf-1", name: "Clase Azul Plata 750ml" }];

describe("the phone keeps the catalog between visits", () => {
  it("first visit downloads it and keeps it; the next visit sends the version and gets 'unchanged' (no download)", async () => {
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      sent.push(body);
      return new Response(JSON.stringify(body.known === "v1|me" ? { unchanged: true } : { result: products, version: "v1|me" }), { status: 200 });
    });
    const first = (await import("./httpRepo")).httpRepo;
    expect(await first.listProducts("ikigai")).toEqual(products);
    expect(sent[0]).toEqual({ args: ["ikigai"] });

    vi.resetModules(); // the app is closed and opened again: nothing in memory
    const again = (await import("./httpRepo")).httpRepo;
    expect(await again.listProducts("ikigai")).toEqual(products);
    expect(sent[1]).toEqual({ args: ["ikigai"], known: "v1|me" });
  });

  it("orders and other changing reads are never kept on the phone", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ result: [], version: "h:x" }), { status: 200 }));
    const repo = (await import("./httpRepo")).httpRepo;
    await repo.listOrders("ikigai");
    expect([...store.keys()].some((k) => k.startsWith("listOrders"))).toBe(false);
  });
});
