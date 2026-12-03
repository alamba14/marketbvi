import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createMarketService } from "@/data/core/service";
import { mockProcessor } from "@/data/mock/cardProcessor";
import { loadCatalog } from "@/data/supabase/catalog";
import { pgStore } from "@/data/supabase/pgStore";
import { freshDb } from "@/data/supabase/testDb";
import { handle } from "./handler";
import type { Ctx } from "./permissions";

const realChef: Ctx = { userId: "u1", name: "Chef", memberships: [{ role: "chef", propertyId: "saba-rock", vendorId: null }] };
const tester: Ctx = { userId: "u2", name: "Founder", memberships: [{ role: "chef", propertyId: "test-kitchen", vendorId: null }] };
const desk: Ctx = { userId: "u3", name: "Desk", memberships: [{ role: "order_desk", propertyId: null, vendorId: null }] };

describe("rehearsal data on the real database", () => {
  it("loads, stays hidden from real people, and keeps the two worlds apart", async () => {
    const { sql } = await freshDb();
    // one statement at a time (PGlite's query() takes one)
    const statements = readFileSync("supabase/rehearsal.sql", "utf8").replace(/--.*$/gm, "").split(";").map((x) => x.trim()).filter(Boolean);
    for (const one of statements) await sql.query(one);
    const catalog = await loadCatalog(sql);
    expect(catalog.properties.find((p) => p.id === "test-kitchen")?.test).toBe(true);
    expect(catalog.vendors.find((v) => v.id === "test-vendor")?.test).toBe(true);
    const svc = createMarketService(pgStore(sql), catalog, mockProcessor);

    const realSees = (await handle(svc, realChef, "listProducts", ["saba-rock"])) as { vendorId: string }[];
    expect(realSees.some((p) => p.vendorId === "test-vendor")).toBe(false);
    const realProps = (await handle(svc, realChef, "listProperties", [])) as { id: string }[];
    expect(realProps.map((p) => p.id)).not.toContain("test-kitchen");
    const realVendors = (await handle(svc, realChef, "listVendors", [])) as { id: string }[];
    expect(realVendors.map((v) => v.id)).not.toContain("test-vendor");

    const testSees = (await handle(svc, tester, "listProducts", ["test-kitchen"])) as { vendorId: string }[];
    expect(new Set(testSees.map((p) => p.vendorId))).toEqual(new Set(["test-vendor"]));
    const deskProps = (await handle(svc, desk, "listProperties", [])) as { id: string }[];
    expect(deskProps.map((p) => p.id)).toContain("test-kitchen");

    await expect(
      handle(svc, tester, "placeOrder", [{ propertyId: "test-kitchen", deliveryDate: "2099-01-05", lines: [{ productId: "rw-limes", qty: 1 }], notes: {} }, "x"]),
    ).rejects.toThrow("only from the test vendor");
  });
});
