// The server keeps the catalog in memory and reloads it only when the database changed (13/12: speed).
import { describe, expect, it } from "vitest";
import { catalogVersion, forgetCatalog, loadCatalog, loadCatalogVersioned } from "./catalog";
import { freshDb } from "./testDb";

describe("catalog cache", () => {
  it("reuses the catalog until any product, photo, vendor or property changes", async () => {
    forgetCatalog();
    const { sql } = await freshDb();
    const first = await loadCatalogVersioned(sql);
    expect((await loadCatalogVersioned(sql)).catalog).toBe(first.catalog); // nothing changed: same object, no reload

    const id = first.catalog.products[0].id;
    await sql.query("update products set price = price + 1 where id = $1", [id]);
    const priced = await loadCatalog(sql);
    expect(priced).not.toBe(first.catalog);
    expect(priced.products.find((p) => p.id === id)!.price).toBe(first.catalog.products[0].price + 1);

    for (const change of [
      "update products set photo = 'found' where id = (select id from products limit 1)",
      "update products set removed_at = now() where id = (select id from products order by id desc limit 1)",
      "update vendors set name = name || ' ' where id = (select id from vendors limit 1)",
      "update properties set name = name || ' ' where id = (select id from properties limit 1)",
      "delete from products where id = (select id from products order by id limit 1)",
    ]) {
      const before = await catalogVersion(sql);
      await sql.query(change);
      expect(await catalogVersion(sql), change).not.toBe(before);
    }
  });
});
