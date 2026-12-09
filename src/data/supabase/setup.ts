// Kitchens and vendors setup (admins): read every place, add or update one. Checks live in src/domain/setup.ts.
import { checkProperty, checkVendor, fromProperty, fromVendor, type PlaceStatus, type PropertySetup, type VendorSetup } from "@/domain/setup";
import type { Sql } from "./pgStore";
import { rowToProperty, rowToVendor } from "./rows";

export type VendorSetupRow = VendorSetup & { test: boolean; products: number; office: number };

export async function listSetup(sql: Sql): Promise<{ properties: (PropertySetup & { test: boolean })[]; vendors: VendorSetupRow[] }> {
  const [p, v, counts] = await Promise.all([
    sql.query("select * from properties order by name"),
    sql.query("select * from vendors order by name"),
    sql.query<{ vendor_id: string; products: number; office: number }>(
      `select v.id as vendor_id,
              (select count(*)::int from products p where p.vendor_id = v.id) as products,
              (select count(*)::int from memberships m where m.vendor_id = v.id and m.role = 'vendor_admin') as office
         from vendors v`,
    ),
  ]);
  const c = new Map(counts.map((r) => [r.vendor_id, r]));
  return {
    properties: p.map((r) => ({ ...fromProperty(rowToProperty(r), r.status as PlaceStatus), test: !!r.is_test })),
    vendors: v.map((r) => ({ ...fromVendor(rowToVendor(r)), test: !!r.is_test, products: c.get(String(r.id))?.products ?? 0, office: c.get(String(r.id))?.office ?? 0 })),
  };
}

export async function saveProperty(sql: Sql, input: PropertySetup, isNew: boolean): Promise<PropertySetup> {
  const p = checkProperty(input);
  const vals = [p.id, p.name, p.kind, p.area, p.deliveryPoint, p.bargeDays, p.status, p.payDayOfMonth, p.approver || null, p.backupApprover || null, p.bank || null, p.phone || null];
  if (isNew) {
    const exists = await sql.query("select 1 from properties where id = $1", [p.id]);
    if (exists.length) throw new Error(`There's already a place called ${p.name}`);
    await sql.query(
      `insert into properties (id, name, kind, area, delivery_point, barge_days, status, pay_day_of_month, approver, backup_approver, bank, phone)
       values ($1, $2, $3, $4, $5, $6::smallint[], $7, $8, $9, $10, $11, $12)`,
      vals,
    );
  } else {
    const done = await sql.query(
      `update properties set name = $2, kind = $3, area = $4, delivery_point = $5, barge_days = $6::smallint[], status = $7,
         pay_day_of_month = $8, approver = $9, backup_approver = $10, bank = $11, phone = $12 where id = $1 returning id`,
      vals,
    );
    if (!done.length) throw new Error("Place not found");
  }
  return p;
}

export async function saveVendor(sql: Sql, input: VendorSetup, isNew: boolean): Promise<VendorSetup> {
  const v = checkVendor(input);
  const clash = await sql.query("select name from vendors where upper(short) = $1 and id <> $2", [v.short, v.id]);
  if (clash.length) throw new Error(`${clash[0].name} already uses the short code ${v.short}`);
  const vals = [
    v.id, v.name, v.short, v.dropPoints, v.deliveryDays, v.minimumOrder, v.phone || null, v.bankName || null, v.accountLast4 || null,
    v.orderCutoff || null, v.orderDaysBefore, v.orderDays, v.closedOnHolidays, v.orderEmail || null, v.orderCc,
  ];
  if (isNew) {
    const exists = await sql.query("select 1 from vendors where id = $1", [v.id]);
    if (exists.length) throw new Error(`There's already a vendor called ${v.name}`);
    await sql.query(
      `insert into vendors (id, name, short, drop_points, delivery_days, minimum_order, phone, bank_name, account_last4,
         order_cutoff, order_days_before, order_days, closed_on_holidays, order_email, order_cc)
       values ($1, $2, $3, $4::text[], $5::smallint[], $6, $7, $8, $9, $10, $11, $12::smallint[], $13, $14, $15::text[])`,
      vals,
    );
  } else {
    const done = await sql.query(
      `update vendors set name = $2, short = $3, drop_points = $4::text[], delivery_days = $5::smallint[], minimum_order = $6,
         phone = $7, bank_name = $8, account_last4 = $9, order_cutoff = $10, order_days_before = $11, order_days = $12::smallint[],
         closed_on_holidays = $13, order_email = $14, order_cc = $15::text[] where id = $1 returning id`,
      vals,
    );
    if (!done.length) throw new Error("Vendor not found");
  }
  return v;
}
