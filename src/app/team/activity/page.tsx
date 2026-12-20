"use client";
// Activity (admins, founder 20/12): who uses the app, how often and what for — hooked, exploring, gone quiet.
// Worked out on the server (src/domain/activity.ts) from what the app writes down (screens, actions, searches
// with no product) plus sign-ins, orders and product changes already in the database.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Card, Pill, Screen, SectionLabel, Title, cx } from "@/components/ui";
import { activityLabelText, type ActivityLabel, type ActivityView, type PersonView } from "@/domain/activity";
import { activitySettings } from "@/domain/settings";
import { dayWord, formatTime, todayISO } from "@/domain/dates";
import { dataSource } from "@/lib/supabase";

const RANGES = [
  { days: 1, label: "Today" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
] as const;

const tone: Record<ActivityLabel, "palm" | "sand" | "mango" | "coral"> = { hooked: "palm", exploring: "sand", quiet: "mango", gone: "coral" };

function seen(ts: string | null) {
  if (!ts) return "Never";
  const word = dayWord(todayISO(new Date(ts)));
  return word === "Today" || word === "Yesterday" ? `${word}, ${formatTime(new Date(ts))}` : word;
}

function Bars({ items, max }: { items: { label: string; count: number }[]; max: number }) {
  return (
    <div className="space-y-1.5">
      {items.map((i) => (
        <div key={i.label} className="grid grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)_2rem] items-center gap-2 text-[14px]">
          <span className="truncate text-mist">{i.label}</span>
          <span className="h-2.5 rounded-full bg-sea">
            <span className="block h-2.5 rounded-full bg-palm" style={{ width: `${max ? Math.round((i.count / max) * 100) : 0}%` }} />
          </span>
          <span className="text-right font-bold tabular">{i.count}</span>
        </div>
      ))}
    </div>
  );
}

function Person({ p, open, onToggle, days }: { p: PersonView; open: boolean; onToggle: () => void; days: number }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <button onClick={onToggle} aria-expanded={open} className="block min-h-14 w-full py-2.5 text-left">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
          <Pill tone={tone[p.label]}>{activityLabelText[p.label]}</Pill>
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[13.5px] text-mist">
            {p.places} · {seen(p.lastSeen)}
          </span>
          <span className="flex shrink-0 gap-[3px]" aria-label={`Active ${p.week.filter(Boolean).length} of the last 7 days`}>
            {p.week.map((on, i) => (
              <span key={i} className={cx("size-2.5 rounded-[3px]", on ? "bg-palm" : "bg-line")} />
            ))}
          </span>
        </span>
      </button>
      {open && (
        <div className="mb-3 rounded-2xl bg-sea p-3 text-[14px]">
          <div className="grid grid-cols-2 gap-2">
            <Fact label="Last seen" value={seen(p.lastSeen)} />
            <Fact label={`Days active (${days === 1 ? "today" : `${days} days`})`} value={`${p.daysActive} · ${p.daysActiveEver} in all`} />
            <Fact label="Uses" value={p.device} />
            <Fact label="On home screen" value={p.homeScreen ? "Yes" : "No"} />
            <Fact label="App open (about hourly)" value={`${p.opens} ${p.opens === 1 ? "time" : "times"}`} />
            <Fact label="Orders placed" value={String(p.ordersPlaced)} />
            <Fact label="Texts sent to them" value={String(p.textsSent)} />
          </div>
          <p className="mt-3 text-[13px] font-bold text-mist">Screens opened</p>
          {p.screens.length ? (
            p.screens.map((s) => <Line key={s.what} left={s.what} right={`${s.hits}×`} />)
          ) : (
            <p className="text-mist">None recorded in this time.</p>
          )}
          <p className="mt-3 text-[13px] font-bold text-mist">What they did</p>
          {p.actions.length ? p.actions.map((a) => <Line key={a.what} left={a.what} right={`${a.hits}×`} />) : <p className="text-mist">Nothing yet in this time.</p>}
          {p.searches.length > 0 && (
            <>
              <p className="mt-3 text-[13px] font-bold text-mist">Searched for</p>
              {p.searches.map((x) => (
                <div key={`${x.found}:${x.what}`} className="flex items-center justify-between gap-3 border-t border-line py-1.5 first:border-t-0">
                  <span className="min-w-0 truncate">{x.what}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {!x.found && <Pill tone="coral">Nothing found</Pill>}
                    <span className="tabular text-mist">{x.hits}×</span>
                  </span>
                </div>
              ))}
            </>
          )}
          <p className="mt-3 text-[12.5px] text-mist">{p.email}</p>
        </div>
      )}
    </li>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white px-3 py-2">
      <p className="text-[12.5px] text-mist">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  );
}

function Line({ left, right }: { left: string; right: string }) {
  return (
    <div className="flex justify-between gap-3 border-t border-line py-1.5 first:border-t-0">
      <span className="min-w-0 truncate">{left}</span>
      <span className="tabular text-mist">{right}</span>
    </div>
  );
}

export default function ActivityScreen() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<ActivityView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<ActivityLabel | "all">("all");

  const load = useCallback(async (d: number) => {
    try {
      const res = await fetch(`/api/activity?days=${d}`);
      const body = await res.json().catch(() => ({ error: `The server didn't answer properly (${res.status}).` }));
      if (!res.ok) return setError(body.error ?? "Couldn't load activity.");
      setError(null);
      setData(body);
    } catch {
      setError("No connection to the server. Check the signal and try again.");
    }
  }, []);

  useEffect(() => {
    if (dataSource === "supabase") void load(days);
  }, [load, days]);

  if (dataSource !== "supabase")
    return (
      <Screen>
        <Title>Activity</Title>
        <Card className="text-mist">On the live app, admins see here who uses MarketBVI, how often and what for.</Card>
      </Screen>
    );

  const t = data?.tiles;
  const people = data?.people.filter((p) => filter === "all" || p.label === filter) ?? [];
  const change = t ? t.active - t.activeBefore : 0;

  return (
    <Screen>
      <Link href="/team" className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> Orders
      </Link>
      <Title sub="Kitchens and vendors. The MarketBVI team is left out.">Activity</Title>

      <div className="flex gap-2" role="group" aria-label="Time">
        {RANGES.map((r) => (
          <button
            key={r.days}
            onClick={() => setDays(r.days)}
            aria-pressed={days === r.days}
            className={cx("min-h-11 flex-1 rounded-full text-[15px] font-semibold", days === r.days ? "bg-palm text-white" : "bg-white text-palm")}
          >
            {r.label}
          </button>
        ))}
      </div>

      {error && <Card className="mt-3 bg-coral-soft text-coral">{error}</Card>}
      {!data && !error && <Card className="mt-3 text-mist">Loading…</Card>}

      {data && t && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Card className="!p-3.5">
              <p className="text-[13px] text-mist">People with access</p>
              <p className="text-[30px] font-bold leading-tight tabular">{t.withAccess}</p>
              <p className="text-[13px] text-mist">
                {t.vendors} at vendors · {t.kitchens} at kitchens
              </p>
            </Card>
            <Card className="!p-3.5">
              <p className="text-[13px] text-mist">Active {days === 1 ? "today" : `in ${days} days`}</p>
              <p className="text-[30px] font-bold leading-tight tabular">{t.active}</p>
              <p className={cx("text-[13px]", change > 0 ? "text-palm" : change < 0 ? "text-coral" : "text-mist")}>
                {t.activeBefore} the {days === 1 ? "day" : `${days} days`} before
              </p>
            </Card>
            <Card className="!p-3.5">
              <p className="text-[13px] text-mist">Came back after day 1</p>
              <p className="text-[30px] font-bold leading-tight tabular">{t.withAccess ? Math.round((t.cameBack / t.withAccess) * 100) : 0}%</p>
              <p className="text-[13px] text-mist">
                {t.cameBack} of {t.withAccess}
              </p>
            </Card>
            <Card className="!p-3.5">
              <p className="text-[13px] text-mist">Did something real</p>
              <p className="text-[30px] font-bold leading-tight tabular">{t.didSomething}</p>
              <p className="text-[13px] text-mist">ordered, confirmed, edited</p>
            </Card>
          </div>

          <SectionLabel>From access to hooked</SectionLabel>
          <Card>
            <Bars items={data.funnel} max={data.funnel[0]?.count ?? 0} />
          </Card>

          <SectionLabel>People</SectionLabel>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setFilter("all")} aria-pressed={filter === "all"} className={cx("min-h-9 rounded-full px-3 text-[14px] font-semibold", filter === "all" ? "bg-ink text-white" : "bg-white text-ink")}>
              All {data.people.length}
            </button>
            {(Object.keys(activityLabelText) as ActivityLabel[]).map((l) => (
              <button
                key={l}
                onClick={() => setFilter(filter === l ? "all" : l)}
                aria-pressed={filter === l}
                className={cx("min-h-9 rounded-full px-3 text-[14px] font-semibold", filter === l ? "bg-ink text-white" : "bg-white text-ink")}
              >
                {activityLabelText[l]} {data.labels[l]}
              </button>
            ))}
          </div>
          <Card className="mt-2.5 !py-1">
            {people.length === 0 ? (
              <p className="py-3 text-mist">Nobody here.</p>
            ) : (
              <ul>
                {people.map((p) => (
                  <Person key={p.userId} p={p} days={days} open={open === p.userId} onToggle={() => setOpen(open === p.userId ? null : p.userId)} />
                ))}
              </ul>
            )}
          </Card>
          <p className="mt-2 text-[13px] text-mist">
            Hooked: active on {activitySettings.hookedDays}+ of the last 7 days. Exploring: comes in, not much yet. Gone quiet: nothing for{" "}
            {activitySettings.quietAfterDays}+ days. Never came back: one day only.
          </p>

          <SectionLabel>Kitchens and vendors</SectionLabel>
          <Card className="!py-1">
            <ul>
              {data.places.map((pl) => (
                <li key={`${pl.kind}:${pl.id}`} className="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{pl.name}</span>
                    <span className="block text-[13.5px] text-mist">
                      {pl.active} of {pl.people} active · {seen(pl.lastSeen)}
                    </span>
                  </span>
                  <span className="text-right text-[13.5px]">
                    {pl.kind === "kitchen" ? (
                      <span className="font-semibold">{pl.ordersPlaced} placed</span>
                    ) : pl.received === 0 ? (
                      <span className="text-mist">No orders</span>
                    ) : (
                      <>
                        <span className="block font-semibold">
                          {pl.confirmed} of {pl.received} confirmed
                        </span>
                        {pl.confirmed > 0 && <span className={cx("block", pl.onTime < pl.confirmed ? "text-coral" : "text-mist")}>{pl.onTime} on time</span>}
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <SectionLabel>Most used screens</SectionLabel>
          <Card>
            {data.screens.length ? (
              <Bars items={data.screens.map((s) => ({ label: s.what, count: s.hits }))} max={data.screens[0].hits} />
            ) : (
              <p className="text-mist">Recorded from 20/12: fills in as people use the app.</p>
            )}
          </Card>

          <SectionLabel>Searches</SectionLabel>
          <Card className="!py-1">
            <p className="pt-2 pb-1 text-[13.5px] text-mist">
              What people look for in Shop, and who. <span className="font-semibold text-coral">Nothing found</span> = no vendor lists it.
            </p>
            {data.searches.length ? (
              <ul>
                {data.searches.map((x) => (
                  <li key={`${x.found}:${x.what}`} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{x.what}</span>
                      <span className="block truncate text-[13.5px] text-mist">{x.who.join(", ")}</span>
                    </span>
                    {!x.found && <Pill tone="coral">Nothing found</Pill>}
                    <span className="tabular text-mist">{x.hits}×</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pb-2 text-mist">Nothing yet.</p>
            )}
          </Card>
          <p className="mt-4 text-[12.5px] text-mist">
            Screens and searches are recorded from 20/12 (each screen at most once every {activitySettings.screenEveryMinutes} minutes). Earlier days come from
            when each person had the app open (their sign-in renews about hourly), orders, confirmations and product changes.
          </p>
        </>
      )}
    </Screen>
  );
}
