import { describe, expect, it } from "vitest";
import { WA_TEMPLATES, templateBody, waVariables } from "./whatsapp";

describe("WhatsApp templates (9/12)", () => {
  it("has one template per alert kind, never starting or ending with a value", () => {
    for (const kind of Object.keys(WA_TEMPLATES) as (keyof typeof WA_TEMPLATES)[]) {
      const body = templateBody(kind);
      expect(body).toMatch(/^\*[^{]/);
      expect(body).not.toMatch(/\}\}\s*$/);
      expect(body.match(/\{\{\d\}\}/g)).toEqual(["{{1}}", "{{2}}"]);
      expect(WA_TEMPLATES[kind].name).toMatch(/^[a-z_]+$/);
    }
  });

  it("splits an alert into its details and its link", () => {
    expect(
      waVariables("MarketBVI: new order — MB-1042 for Saba Rock, Thursday 10/12. Please confirm by 8 pm the evening before: https://marketbvi.vercel.app/vendor"),
    ).toEqual({ "1": "new order — MB-1042 for Saba Rock, Thursday 10/12. Please confirm by 8 pm the evening before.", "2": "https://marketbvi.vercel.app/vendor" });
    expect(waVariables("MarketBVI reminder: 2 changes on MB-1 still to answer by 9:30 pm: https://x.app/buyer/orders/MB-1")["1"]).toBe("2 changes on MB-1 still to answer by 9:30 pm.");
    expect(waVariables("Boxes left Road Town at 8:15 am. https://x.app/buyer")).toEqual({ "1": "Boxes left Road Town at 8:15 am.", "2": "https://x.app/buyer" });
    expect(waVariables("MarketBVI: this is a test text. Alerts work.")["2"]).toBe("https://marketbvi.vercel.app");
    expect(waVariables("a\nb\tc https://x.app")["1"]).toBe("a b c.");
  });
});
