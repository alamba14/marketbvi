// America/Tortola is UTC−4 all year (no daylight saving). We use a fixed
// offset so the logic is identical on the server, in tests and in any browser.
import type { Weekday } from "./types";
import { marketClosedDays } from "./settings";

/** A day MarketBVI doesn't work ("Christmas Day"), or null. */
export const marketClosedOn = (iso: string): string | null => marketClosedDays[iso] ?? null;

const OFFSET_MS = -4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A Date whose UTC fields read as Tortola local time. */
function local(now: Date): Date {
  return new Date(now.getTime() + OFFSET_MS);
}

export function todayISO(now: Date = new Date()): string {
  return local(now).toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  return new Date(d.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export function weekdayOf(iso: string): Weekday {
  return new Date(iso + "T00:00:00Z").getUTCDay() as Weekday;
}

/** "Tuesday 26/11" */
export function formatDay(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${WEEKDAYS[d.getUTCDay()]} ${dd}/${mm}`;
}

/** { top: "Tue", bottom: "26/11" } for day chips */
export function dayChip(iso: string): { top: string; bottom: string } {
  const d = new Date(iso + "T00:00:00Z");
  return {
    top: WEEKDAYS_SHORT[d.getUTCDay()],
    bottom: `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
  };
}

/** The UTC instant of a Tortola local date + "HH:MM". */
export function tortolaInstant(iso: string, hhmm: string): Date {
  const [h, m] = hhmm.split(":").map(Number);
  const utcMidnight = new Date(iso + "T00:00:00Z").getTime();
  return new Date(utcMidnight + (h * 60 + m) * 60 * 1000 - OFFSET_MS);
}

/** "8 pm", "9:30 pm", "10:40" style → keep 24h for sailings, friendly for evening deadlines. */
export function friendlyTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** "in 2 h 5 min" / "in 40 min" / "passed" */
export function countdown(target: Date, now: Date = new Date()): string {
  const diff = target.getTime() - now.getTime();
  if (diff <= 0) return "passed";
  const mins = Math.floor(diff / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h >= 24) return `in ${Math.floor(h / 24)} d ${h % 24} h`;
  return h > 0 ? `in ${h} h ${m} min` : `in ${m} min`;
}

export function formatTimestamp(isoTs: string): string {
  const d = local(new Date(isoTs));
  const iso = d.toISOString().slice(0, 10);
  const hh = d.getUTCHours();
  const mm = d.getUTCMinutes();
  return `${formatDay(iso)}, ${friendlyTime(`${hh}:${String(mm).padStart(2, "0")}`)}`;
}

/** The day a delivery's cutoff (10 am), vendor confirmations (1 pm) and chef answers (3 pm) happen. */
export function orderDay(deliveryDate: string): string {
  // The weekday before delivery: orders, confirmations and answers happen Monday to Friday (founder, 11/12).
  // Saturday's and Monday's deliveries are both ordered on Friday.
  // Days MarketBVI doesn't work (e.g. Christmas) are skipped too: Monday 28/12 is ordered on Thursday 24/12.
  let d = addDays(deliveryDate, -1);
  while (weekdayOf(d) === 0 || weekdayOf(d) === 6 || marketClosedOn(d)) d = addDays(d, -1);
  return d;
}

/** "11:50 am" for an instant, in Tortola time. */
export function formatTime(d: Date): string {
  const l = local(d);
  return friendlyTime(`${l.getUTCHours()}:${String(l.getUTCMinutes()).padStart(2, "0")}`);
}

/** "Today" / "Tomorrow" / "Thursday" (within a week) / "Thursday 11/12". */
export function dayWord(iso: string, now: Date = new Date()): string {
  const today = todayISO(now);
  if (iso === today) return "Today";
  if (iso === addDays(today, 1)) return "Tomorrow";
  if (iso === addDays(today, -1)) return "Yesterday";
  const d = new Date(iso + "T00:00:00Z");
  const t = new Date(today + "T00:00:00Z");
  const days = Math.round((d.getTime() - t.getTime()) / DAY_MS);
  return days > 0 && days < 7 ? WEEKDAYS[d.getUTCDay()] : formatDay(iso);
}

/** "Good morning" / "Good afternoon" / "Good evening", Tortola time. */
export function greeting(now: Date = new Date()): string {
  const h = local(now).getUTCHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
