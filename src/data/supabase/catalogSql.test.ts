import { describe, expect, it } from "vitest";
import { planImport } from "@/domain/catalogImport";
import { catalogSql } from "./catalogSql";
import { freshDb } from "./testDb";

describe("catalog import SQL on Postgres", () => {
  it("adds new vendors and products, updates prices on a second run, deletes nothing", async () => {
    const { sql, db } = await freshDb();
    const before = (await sql.query<{ n: number }>("select count(*)::int n from products"))[0].n;
    const first = planImport([
      { vendor: "Mangia", category: "Pasta & Sauces", sku: "P1", product: "Spaghetti, De Cecco", size: "5 kg", unit_price: "24" },
      { vendor: "RiteWay", category: "Seafood", sku: "S1", product: "Salmon fillet", size: "per lb", unit_price: "13.99", price_type: "per lb" },
    ]);
    await db.exec(catalogSql(first, "test.csv"));
    expect((await sql.query<{ n: number }>("select count(*)::int n from products"))[0].n).toBe(before + 2);
    expect((await sql.query("select name, phone from vendors where id = 'mangia'"))[0]).toMatchObject({ name: "Mangia", phone: null });

    await db.exec(catalogSql(planImport([{ vendor: "Mangia", category: "Pasta", sku: "P1", product: "Spaghetti, De Cecco", size: "5 kg", unit_price: "25.50" }]), "test2.csv"));
    expect((await sql.query<{ price: string }>("select price from products where vendor_id = 'mangia' and sku = 'P1'"))[0].price).toBe("25.50");
    expect((await sql.query<{ n: number }>("select count(*)::int n from products"))[0].n).toBe(before + 2);
  });
});
