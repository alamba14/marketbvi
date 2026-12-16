import { describe, expect, it } from "vitest";
import { fromProperty, fromVendor } from "../../domain/setup";
import { loadCatalog } from "./catalog";
import { rowsToVendorOrder, vendorOrderToRows } from "./rows";
import { saveProperty, saveVendor } from "./setup";
import { freshDb } from "./testDb";
import type { VendorOrder } from "../../domain/types";

// Purchase orders (migration 0024): kitchens' numbering, vendors' customer numbers and each vendor order's PO number.
describe("purchase orders on the real database", () => {
  it("saves a kitchen's series and a vendor's customer numbers, and reads them back", async () => {
    const { sql } = await freshDb();
    const cat = await loadCatalog(sql);
    const saba = cat.properties.find((p) => p.id === "saba-rock")!;
    await saveProperty(sql, { ...fromProperty(saba, "active"), po: { mode: "series", prefix: "sbr-", start: 1042 } }, false);
    const rw = cat.vendors.find((v) => v.id === "riteway")!;
    await saveVendor(sql, { ...fromVendor(rw), customerNumbers: { "saba-rock": " SR-0042 ", "oil-nut-bay": "" } }, false);
    const after = await loadCatalog(sql);
    expect(after.properties.find((p) => p.id === "saba-rock")!.po).toEqual({ mode: "series", prefix: "SBR-", start: 1042 });
    expect(after.properties.find((p) => p.id === "oil-nut-bay")!.po).toBeUndefined();
    expect(after.vendors.find((v) => v.id === "riteway")!.customerNumbers).toEqual({ "saba-rock": "SR-0042" });
  });

  it("keeps a vendor order's PO number", () => {
    const vo = { id: "MB-3001-RW", orderId: "MB-3001", vendorId: "riteway", propertyId: "saba-rock", status: "sent", poNumber: "SBR-1042",
      shipment: { vendorId: "riteway", deliveryDate: "2026-12-01", route: "speedys_gun_creek", dropPoint: "speedys_road_town", dropBy: "10:00", sailing: "10:40", eta: "11:45", arrivesAt: "Gun Creek", goods: 10, estBoxes: 1, estHeavyBoxes: 0, note: null, excluded: false },
      lines: [], note: "", confirmBy: "2026-11-30T17:00:00.000Z", confirmedAt: null, confirmedBy: null, boxesPacked: null, heavyBoxesPacked: null,
      newDayOffer: null, newDayAnswer: null, vendorNote: "", reminders: 0, checkpoints: [], checkIn: null, credits: [] } as unknown as VendorOrder;
    const rows = vendorOrderToRows(vo);
    expect(rows.vendorOrder.po_number).toBe("SBR-1042");
    expect(rowsToVendorOrder({ ...rows, vendorOrder: { ...rows.vendorOrder } } as never).poNumber).toBe("SBR-1042");
  });
});
