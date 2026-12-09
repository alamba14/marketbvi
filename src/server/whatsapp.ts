// WhatsApp templates at Twilio (founder, 9/12): create one per alert kind, ask Meta to approve it ("utility"),
// and read back Meta's answer. Twilio's Content API, called directly (no extra package). Server only.
import type { AlertKind } from "@/domain/alerts";
import { SAMPLE, WA_TEMPLATES, templateBody } from "@/domain/whatsapp";
import type { Sql } from "@/data/supabase/pgStore";

type Env = Record<string, string | undefined>;
const CONTENT = "https://content.twilio.com/v1/Content";

function auth(env: Env) {
  const sid = env.TWILIO_ACCOUNT_SID;
  const token = env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) throw new Error("Add the Twilio keys in Vercel first (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN).");
  return `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`;
}

async function twilio(env: Env, url: string, body?: unknown) {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { authorization: auth(env), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(json.message ?? `Twilio ${res.status}`));
  return json;
}

export interface TemplateRow {
  kind: AlertKind;
  name: string;
  status: string;
  reason: string | null;
}

export async function listTemplates(sql: Sql): Promise<TemplateRow[]> {
  const rows = await sql.query<{ kind: AlertKind; status: string; reason: string | null }>("select kind, status, reason from whatsapp_templates");
  const by = new Map(rows.map((r) => [r.kind, r]));
  return (Object.keys(WA_TEMPLATES) as AlertKind[]).map((kind) => ({
    kind,
    name: WA_TEMPLATES[kind].name,
    status: by.get(kind)?.status ?? "not created",
    reason: by.get(kind)?.reason ?? null,
  }));
}

/** Approved templates, by alert kind → Twilio content id (HX…). */
export async function approvedTemplates(sql: Sql): Promise<Map<string, string>> {
  const rows = await sql.query<{ kind: string; content_sid: string }>("select kind, content_sid from whatsapp_templates where status = 'approved'");
  return new Map(rows.map((r) => [r.kind, r.content_sid]));
}

/** Create the missing templates (or ones Meta rejected) and send each to Meta for approval. */
export async function setUpTemplates(sql: Sql, env: Env = process.env): Promise<{ created: number; errors: string[] }> {
  auth(env);
  const have = new Map((await sql.query<{ kind: string; status: string }>("select kind, status from whatsapp_templates")).map((r) => [r.kind, r.status]));
  let created = 0;
  const errors: string[] = [];
  for (const kind of Object.keys(WA_TEMPLATES) as AlertKind[]) {
    const st = have.get(kind);
    if (st && !["rejected", "error"].includes(st)) continue;
    const t = WA_TEMPLATES[kind];
    const name = st ? `${t.name}_${Date.now().toString(36).slice(-4)}` : t.name; // a rejected name can't be reused at Meta
    try {
      const c = await twilio(env, CONTENT, { friendly_name: name, language: "en", variables: SAMPLE, types: { "twilio/text": { body: templateBody(kind) } } });
      const sid = String(c.sid);
      let status = "created";
      let reason: string | null = null;
      try {
        await twilio(env, `${CONTENT}/${sid}/ApprovalRequests/whatsapp`, { name, category: "UTILITY" });
        status = "pending";
      } catch (e) {
        status = "error";
        reason = `Created, but not sent to Meta: ${e instanceof Error ? e.message : e}. A WhatsApp sender must be registered first.`;
      }
      await sql.query(
        `insert into whatsapp_templates (kind, content_sid, status, reason) values ($1, $2, $3, $4)
         on conflict (kind) do update set content_sid = excluded.content_sid, status = excluded.status, reason = excluded.reason, updated_at = now()`,
        [kind, sid, status, reason],
      );
      created++;
    } catch (e) {
      errors.push(`${t.name}: ${e instanceof Error ? e.message : e}`);
    }
  }
  return { created, errors };
}

/** Ask Twilio what Meta said about each template still waiting. */
export async function refreshTemplates(sql: Sql, env: Env = process.env): Promise<number> {
  auth(env);
  const rows = await sql.query<{ kind: string; content_sid: string }>("select kind, content_sid from whatsapp_templates where status in ('created', 'pending', 'paused', 'error')");
  let changed = 0;
  for (const r of rows) {
    try {
      const a = await twilio(env, `${CONTENT}/${r.content_sid}/ApprovalRequests`);
      const w = (a.whatsapp ?? {}) as { status?: string; rejection_reason?: string; name?: string; category?: string };
      let status = (w.status ?? "").toLowerCase();
      // Never actually sent to Meta (e.g. the request was refused before the sender existed): send it now.
      if (!status || status === "unsubmitted") {
        try {
          await twilio(env, `${CONTENT}/${r.content_sid}/ApprovalRequests/whatsapp`, { name: w.name || `mbvi_${r.kind}`, category: "UTILITY" });
          status = "submitted";
        } catch (e) {
          await sql.query("update whatsapp_templates set status = 'error', reason = $2, updated_at = now() where kind = $1", [
            r.kind, `Not sent to Meta: ${e instanceof Error ? e.message : e}`,
          ]);
          continue;
        }
      }
      const mapped = status === "approved" ? "approved" : status === "rejected" ? "rejected" : status === "paused" ? "paused" : "pending";
      // Keep Meta's own word (received, pending, submitted…) so the screen shows exactly where it is.
      const reason = w.rejection_reason || (mapped === "pending" ? `Meta status: ${status}` : null);
      await sql.query("update whatsapp_templates set status = $2, reason = $3, updated_at = now() where kind = $1", [r.kind, mapped, reason]);
      changed++;
    } catch {
      /* try again next time */
    }
  }
  return changed;
}
