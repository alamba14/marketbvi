import { describe, expect, it } from "vitest";
import { sessionPooler } from "./db";

describe("database url", () => {
  it("uses the session pooler (full protocol) instead of the transaction pooler", () => {
    expect(sessionPooler("postgresql://u:p@aws-1-us-west-2.pooler.supabase.com:6543/postgres")).toBe("postgresql://u:p@aws-1-us-west-2.pooler.supabase.com:5432/postgres");
    expect(sessionPooler("postgresql://u:p@localhost:6543/postgres")).toBe("postgresql://u:p@localhost:6543/postgres");
  });
});
