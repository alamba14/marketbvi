import { describe, expect, it } from "vitest";
import type { MarketService } from "@/data/core/service";
import { products } from "@/data/mock/seed";
import { handle } from "./handler";
import type { Ctx } from "./permissions";

const driver: Ctx = { userId: "d1", name: "Leroy", memberships: [{ role: "driver", propertyId: null, vendorId: null }] };
const svc = { listProducts: async () => products, listProperties: async () => [], listVendors: async () => [] } as unknown as MarketService;

describe("drivers never receive prices", () => {
  it("the catalogue comes without prices", async () => {
    const got = (await handle(svc, driver, "listProducts", [""])) as { price: number; name: string }[];
    expect(got.length).toBe(products.length);
    expect(got.every((p) => p.price === 0)).toBe(true);
    expect(got[0].name).toBe(products[0].name);
  });
});
