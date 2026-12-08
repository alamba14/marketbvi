import { describe, expect, it } from "vitest";
import type { OrderLine, Product, VendorOrder } from "./types";
import { usualText, usuals } from "./usuals";

const line = (productId: string, qtyOrdered: number): OrderLine =>
  ({ id: `${productId}-${qtyOrdered}`, productId, name: productId, pack: "", unit: "case", qtyOrdered, price: 1, qtyConfirmed: null, change: null, answer: null });
const vo = (date: string, lines: OrderLine[], status: VendorOrder["status"] = "checked_in"): VendorOrder =>
  ({ id: `MB-${date}`, status, shipment: { deliveryDate: date }, lines }) as unknown as VendorOrder;
const product = (id: string): Product => ({ id }) as Product;

describe("my list (usuals)", () => {
  const orders = [
    vo("2026-12-01", [line("limes", 4), line("prosecco", 2)]),
    vo("2026-11-24", [line("limes", 4), line("salmon", 10)]),
    vo("2026-11-17", [line("limes", 6)]),
    vo("2026-11-10", [line("limes", 2), line("prosecco", 0)]),
    vo("2026-12-08", [line("limes", 50)], "removed"), // removed: not counted
  ];

  it("lists what the kitchen orders, most often first, with the usual quantity", () => {
    const u = usuals(orders, ["limes", "prosecco", "salmon"].map(product));
    expect(u.map((x) => x.productId)).toEqual(["limes", "prosecco", "salmon"]);
    expect(u[0]).toEqual({ productId: "limes", times: 4, usualQty: 4, lastDate: "2026-12-01" });
    expect(u[1]).toMatchObject({ times: 1, usualQty: 2, lastDate: "2026-12-01" }); // the 0 line doesn't count
  });

  it("on a tie, the most recent quantity wins; products gone from the catalog drop off", () => {
    const u = usuals([vo("2026-12-01", [line("limes", 3)]), vo("2026-11-24", [line("limes", 5)])], [product("limes")]);
    expect(u[0].usualQty).toBe(3);
    expect(usuals(orders, [product("salmon")]).map((x) => x.productId)).toEqual(["salmon"]);
  });

  it("adds up a product ordered twice in one delivery, and reads plainly", () => {
    const u = usuals([vo("2026-12-01", [line("limes", 2), line("limes", 1)])], [product("limes")]);
    expect(u[0]).toMatchObject({ times: 1, usualQty: 3 });
    expect(usualText({ productId: "x", times: 4, usualQty: 2.5, lastDate: "" }, "lb")).toBe("Usually 2.5 lb · ordered 4 times");
    expect(usualText({ productId: "x", times: 1, usualQty: 3, lastDate: "" }, "case")).toBe("Usually 3 cases");
    expect(usualText({ productId: "x", times: 2, usualQty: 2, lastDate: "" }, "bunch")).toBe("Usually 2 bunches · ordered 2 times");
  });
});
