import { describe, expect, it } from "vitest";
import { barcodeCandidates, isStoreCode, offPhotoUrl } from "./photos";

describe("product photos by barcode", () => {
  it("tries the code as written and as EAN-13", () => {
    expect(barcodeCandidates("074410942717")).toEqual(["074410942717", "0074410942717"]);
    expect(barcodeCandidates("5000112548167")).toEqual(["5000112548167"]);
    expect(barcodeCandidates("abc")).toEqual([]);
  });
  it("skips the shop's own in-store codes", () => {
    expect(isStoreCode("100000002452")).toBe(true);
    expect(isStoreCode("0100000001615")).toBe(true);
    expect(isStoreCode("074410942717")).toBe(false);
  });
  it("takes only an exact match with a photo from Open Food Facts' own image server", () => {
    const ok = { status: 1, product: { image_front_small_url: "https://images.openfoodfacts.org/images/products/007/441/094/2717/front_en.3.200.jpg" } };
    expect(offPhotoUrl("0074410942717", ok)).toMatch(/front_en/);
    expect(offPhotoUrl("x", { status: 0 })).toBeNull();
    expect(offPhotoUrl("x", { status: 1, product: { image_front_small_url: "https://evil.example/x.jpg" } })).toBeNull();
  });
});
