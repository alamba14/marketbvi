import { describe, expect, it } from "vitest";
import { isInlinePhoto, isPhotoName, newPhotoName } from "./photos";

describe("photo names", () => {
  const id = "3f2c1a9e-0b7d-4c2e-9a51-2d6f0e8b4c11";
  it("groups by the Tortola month", () => {
    expect(newPhotoName(new Date("2026-12-01T02:00:00Z"), id)).toBe(`2026-11/${id}.jpg`); // still 30/11 in Tortola
    expect(newPhotoName(new Date("2026-12-01T05:00:00Z"), id)).toBe(`2026-12/${id}.jpg`);
  });
  it("tells stored names from demo images", () => {
    expect(isPhotoName(`2026-12/${id}.jpg`)).toBe(true);
    expect(isPhotoName("../secret.jpg")).toBe(false);
    expect(isInlinePhoto("data:image/jpeg;base64,xx")).toBe(true);
    expect(isInlinePhoto(`2026-12/${id}.jpg`)).toBe(false);
  });
});
