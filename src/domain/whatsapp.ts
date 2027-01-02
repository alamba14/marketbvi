// WhatsApp message templates (founder, 9/12). WhatsApp only lets a business start a conversation with a template
// Meta has approved, so each alert kind gets one "utility" template: a fixed title, the alert's details as {{1}},
// and the link as {{2}}. The details are the same words the text alert uses. Pure: created and sent in src/server.
import type { AlertKind } from "./alerts";

export interface WaTemplate {
  /** Template name at Meta: lower case, underscores. */
  name: string;
  title: string;
  /** What to do, after the link. */
  action: string;
}

export const WA_TEMPLATES: Record<AlertKind, WaTemplate> = {
  new_order: { name: "mbvi_new_order", title: "New MarketBVI order", action: "Please open the order and confirm it." },
  confirm_reminder: { name: "mbvi_confirm_reminder", title: "MarketBVI reminder: orders to confirm", action: "Please confirm before the deadline." },
  changes: { name: "mbvi_changes", title: "Your vendor changed your MarketBVI order", action: "Please answer the changes." },
  changes_reminder: { name: "mbvi_changes_reminder", title: "MarketBVI reminder: changes to answer", action: "Please answer before the deadline." },
  on_the_way: { name: "mbvi_on_the_way", title: "Your MarketBVI delivery is on the way", action: "You can follow it in the app." },
  at_gun_creek: { name: "mbvi_at_gun_creek", title: "Your MarketBVI boxes were handed over", action: "Please count the boxes and check in." },
  check_in_reminder: { name: "mbvi_check_in_reminder", title: "MarketBVI reminder: check in your delivery", action: "Please check in today." },
  credit: { name: "mbvi_credit", title: "MarketBVI credit request", action: "Please approve or dispute it within 48 hours." },
  problem: { name: "mbvi_problem", title: "MarketBVI order desk: a problem to fix", action: "Please fix it in the order desk." },
  pay_day: { name: "mbvi_pay_day", title: "MarketBVI statements and pay day", action: "Please review and approve." },
  price_list: { name: "mbvi_price_list", title: "MarketBVI: this week's price list", action: "Please send it today so kitchens order at the right prices." },
  driver_run: { name: "mbvi_driver_run", title: "Your MarketBVI run today", action: "Have a good run." },
  test: { name: "mbvi_test", title: "MarketBVI test message", action: "Alerts are working." },
  // Kitchens follow their order (29/12).
  order_placed: { name: "mbvi_order_placed", title: "Your MarketBVI order was placed", action: "You can follow it in the app." },
  order_confirmed: { name: "mbvi_order_confirmed", title: "Your MarketBVI order is confirmed", action: "You can follow it in the app." },
  desk_new_order: { name: "mbvi_desk_new_order", title: "MarketBVI: a new order came in", action: "Follow it on the order desk." },
  answers: { name: "mbvi_answers", title: "MarketBVI: the kitchen answered your changes", action: "Pack the order as answered." },
  drop_reminder: { name: "mbvi_drop_reminder", title: "MarketBVI: drop today at Speedy's", action: "Mark the boxes dropped in the app." },
  not_dropped: { name: "mbvi_not_dropped", title: "MarketBVI: boxes not dropped yet", action: "Please act now." },
  vendor_late: { name: "mbvi_vendor_late", title: "MarketBVI: a vendor hasn't confirmed yet", action: "We'll keep you posted." },
  sailing_changed: { name: "mbvi_sailing_changed", title: "MarketBVI: boxes moved to a later sailing", action: "Plan for the new time." },
};

/** The template's text at Twilio/Meta. Fixed words at both ends (Meta refuses a template that starts or ends with a variable). */
export function templateBody(kind: AlertKind): string {
  const t = WA_TEMPLATES[kind];
  return `*${t.title}*\n\n{{1}}\n\nOpen MarketBVI: {{2}}\n${t.action}`;
}

/** Example values Meta reviews with the template. */
export const SAMPLE: Record<"1" | "2", string> = {
  "1": "MB-1042 for Saba Rock, Thursday 10/12. Confirm by 8 pm the evening before.",
  "2": "https://marketbvi.vercel.app/vendor",
};

/** Split an alert's text into the template's two values: the details, and the link (the last web address). */
export function waVariables(text: string): { "1": string; "2": string } {
  const links = text.match(/https?:\/\/\S+/g) ?? [];
  const link = links.at(-1) ?? "https://marketbvi.vercel.app";
  let details = text.slice(0, text.lastIndexOf(link) >= 0 ? text.lastIndexOf(link) : text.length);
  details = details
    .replace(/^MarketBVI( reminder| problem| run today)?:\s*/, "")
    .replace(/[\s:—-]+$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  // WhatsApp values: no line breaks or tabs, and the whole message under 1,024 letters.
  details = details.replace(/[\n\t]/g, " ").slice(0, 700) || "There's an update for you.";
  if (!/[.!?)]$/.test(details)) details += ".";
  return { "1": details, "2": link.replace(/[.,;)]+$/, "") };
}
