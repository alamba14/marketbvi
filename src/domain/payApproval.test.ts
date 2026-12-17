import { afterAll, describe, expect, it, vi } from "vitest";
import { mockRepo } from "../data/mock/mockRepo";

vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => vi.useRealTimers());

describe("approving a month (flow 5)", () => {
  it("can't happen while the month is still running — only from its preview day", async () => {
    await mockRepo.resetDemo();
    vi.setSystemTime(new Date("2026-12-04T14:00:00Z"));
    await expect(mockRepo.approvePaymentRun("saba-rock", "2026-12", { who: "Kim" })).rejects.toThrow("can be approved from Friday 01/01"); // month closes on its last day (17/12)
  });
});

describe("cards on file", () => {
  it("keep only the brand and last 4 digits — never a card number", async () => {
    await expect(mockRepo.setCard("saba-rock", { brand: "Visa", last4: "4242", token: "4111111111111111" }, { who: "Desk" })).rejects.toThrow("never the full number");
    await expect(mockRepo.setCard("saba-rock", { brand: "Visa", last4: "42", token: "manual" }, { who: "Desk" })).rejects.toThrow("last 4 digits");
    await mockRepo.setCard("saba-rock", { brand: "Visa", last4: "4242", token: "manual-saba-rock-4242" }, { who: "Desk" });
    expect((await mockRepo.getCard("saba-rock"))?.last4).toBe("4242");
  });
});
