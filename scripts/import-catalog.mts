// Vendor catalog import: CSV (MarketBVI_products_import.csv layout) → supabase/catalog_import.sql + a report.
// Run: npm run catalog:import -- path/to/file.csv
// The SQL adds missing vendors and adds or updates products (matched by vendor + SKU). It never deletes:
// products already ordered stay, and anything the file can't price is listed in the report, not guessed.
import { readFileSync, writeFileSync } from "node:fs";
import { parseCsv, planImport } from "../src/domain/catalogImport.ts";
import { catalogSql } from "../src/data/supabase/catalogSql.ts";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run catalog:import -- path/to/MarketBVI_products_import.csv");
  process.exit(1);
}
const plan = planImport(parseCsv(readFileSync(file, "utf8")));

const sql = catalogSql(plan, file.split("/").pop() ?? file);
writeFileSync(new URL("../supabase/catalog_import.sql", import.meta.url), sql);

const lines = [
  `# Catalog import report`,
  ``,
  `Source: ${file.split("/").pop()} · ${plan.products.length} products loaded · ${plan.skipped.length} skipped · ${plan.flagged.length} flagged to check`,
  ``,
  `## Products per vendor`,
  ...Object.entries(plan.byVendor).sort((a, b) => b[1] - a[1]).map(([v, n]) => `- ${plan.vendors.find((x) => x.id === v)?.name ?? v}: ${n}`),
  ``,
  `## Vendors with placeholder delivery details (confirm at the setup visit)`,
  ...plan.vendors.filter((v) => v.toConfirm).map((v) => `- ${v.name}: drop points ${v.dropPoints.join(", ")}, days ${v.deliveryDays.join(",")}, minimum $${v.minimumOrder}`),
  ``,
  `## Skipped (not loaded)`,
  ...plan.skipped.map((s) => `- row ${s.row}, ${s.vendor}: ${s.product || "(no name)"} — ${s.reason}`),
  ``,
  `## Flagged in the sheet (loaded, check the price)`,
  ...plan.flagged.map((f) => `- ${f.id} ${f.name}: ${f.note}`),
  ``,
];
writeFileSync(new URL("../docs/catalog-import-report.md", import.meta.url), lines.join("\n"));
console.log(lines.slice(0, 4 + Object.keys(plan.byVendor).length + 1).join("\n"));
console.log("Wrote supabase/catalog_import.sql and docs/catalog-import-report.md");
