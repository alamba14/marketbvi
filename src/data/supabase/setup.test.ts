import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadCatalog } from "./catalog";
import { listSetup, saveProperty, saveVendor } from "./setup";
import { freshDb } from "./testDb";
import { paySettings } from "../../domain/settings";

// These cover banking switched on; the trial keeps bank details on hold (bankLater.test.ts).
beforeAll(() => {
  paySettings.bankDetailsRequired = true;
});
afterAll(() => {
  paySettings.bankDetailsRequired = false;
});


describe("kitchens and vendors setup on the real database", () => {
  it("adds a pending kitchen, then makes it active so it can order", async () => {
    const { sql } = await freshDb();
    const k = { name: "Bitter End", kind: "hotel" as const, area: "north_sound" as const, deliveryPoint: "gun_creek" as const, bargeDays: [], payDayOfMonth: 5, approver: "", backupApprover: "", bank: "", phone: "", status: "pending" as const };
    await saveProperty(sql, k, true);
    expect((await loadCatalog(sql)).properties.find((p) => p.id === "bitter-end")?.hold).toBe("pending"); // listed, but not ordering yet
    await expect(saveProperty(sql, { ...k, id: "bitter-end", status: "active" }, false)).rejects.toThrow("approver");
    await expect(saveProperty(sql, { ...k, id: "bitter-end", status: "active", approver: "GM Sam" }, false)).rejects.toThrow("bank");
    await saveProperty(sql, { ...k, id: "bitter-end", status: "active", approver: "GM Sam", bank: "FirstBank", phone: "340 1234" }, false);
    const p = (await loadCatalog(sql)).properties.find((x) => x.id === "bitter-end")!;
    expect(p).toMatchObject({ approver: "GM Sam", phone: "+12843401234" });
    expect(p.hold).toBeUndefined();
    await expect(saveProperty(sql, k, true)).rejects.toThrow("already a place");
    expect((await listSetup(sql)).properties.find((x) => x.id === "bitter-end")?.status).toBe("active");
  });
  it("adds a vendor and updates its days and minimum; short codes stay unique", async () => {
    const { sql } = await freshDb();
    const v = { name: "Island Fish Co", short: "IFC", dropPoints: ["speedys_road_town" as const], deliveryDays: [1, 3, 5] as (0 | 1 | 2 | 3 | 4 | 5 | 6)[], minimumOrder: 150, phone: "340 5555", bankName: "CIBC", accountLast4: "1234",
      lateOrders: false, closedOnHolidays: false, orderEmail: "", orderCc: [] as string[], ownDeliveryEta: "" };
    await saveVendor(sql, v, true);
    expect((await loadCatalog(sql)).vendors.find((x) => x.id === "island-fish-co")!.lateOrders).toBeUndefined();
    await saveVendor(sql, { ...v, id: "island-fish-co", deliveryDays: [2, 4], minimumOrder: 200, lateOrders: true, closedOnHolidays: true, orderEmail: "orders@ifc.vg", orderCc: ["boss@ifc.vg"], customerNumbers: { ikigai: "B179" } }, false);
    // Saved as a JSON object, not a string holding JSON (QA 25/12).
    const [cn] = await sql.query<{ t: string }>("select jsonb_typeof(customer_numbers) as t from vendors where id = 'island-fish-co'");
    expect(cn.t).toBe("object");
    const got = (await loadCatalog(sql)).vendors.find((x) => x.id === "island-fish-co")!;
    expect(got).toMatchObject({ deliveryDays: [2, 4], minimumOrder: 200, accountMasked: "•••• 1234", lateOrders: true, closedOnHolidays: true, orderEmail: "orders@ifc.vg", orderCc: ["boss@ifc.vg"] });
    const rw = (await listSetup(sql)).vendors.find((x) => x.id === "riteway")!;
    await expect(saveVendor(sql, { ...v, name: "Other", short: rw.short }, true)).rejects.toThrow("already uses the short code");
  });
  it("counts each vendor's products and office people for the checklist", async () => {
    const { sql } = await freshDb({ seed: true });
    const { vendors } = await listSetup(sql);
    const rw = vendors.find((v) => v.id === "riteway")!;
    expect(rw.products).toBeGreaterThan(0);
    expect(rw.office).toBe(0);
  });
});
