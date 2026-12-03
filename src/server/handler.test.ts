import { describe, expect, it } from "vitest";
import { badPhoto } from "./handler";

const name = "2026-12/3f2c1a9e-0b7d-4c2e-9a51-2d6f0e8b4c11.jpg";

describe("photos sent to the server", () => {
  it("accepts stored photo names or no photo", () => {
    expect(badPhoto(["vo-1", [{ stage: "dropped", count: 3, photo: name }]])).toBe(false);
    expect(badPhoto(["vo-1", { lines: [{ lineId: "1", result: "ok" }] }])).toBe(false);
  });
  it("refuses images in the row and odd names", () => {
    expect(badPhoto(["vo-1", { lines: [{ lineId: "1", photo: "data:image/jpeg;base64,AAAA" }] }])).toBe(true);
    expect(badPhoto([{ photo: "../../other.jpg" }])).toBe(true);
  });
});
