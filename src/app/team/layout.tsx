"use client";
import { dataSource, inTour } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BottomTabs } from "@/components/BottomTabs";
import { DueJobs } from "@/components/DueJobs";
import { TopBar } from "@/components/TopBar";
import { dueInfo } from "@/components/team/tasks";
import { useTeam } from "@/components/team/useTeam";
import { useHydrated, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function TeamLayout({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const session = useSession((s) => s.session);
  const router = useRouter();
  const { data: charges = [] } = useRepo((r) => r.listCardCharges(), []);
  const { tasks, now } = useTeam();
  const todo = tasks.filter((t) => t.kind !== "drops" || dueInfo(t.due, now).st === "late").length;
  const unread = useUnreadMessages();

  useEffect(() => {
    if (hydrated && session?.kind !== "team" && !inTour()) router.replace("/"); // the walkthrough switches screens itself
  }, [hydrated, session, router]);

  if (!hydrated || session?.kind !== "team") return null;

  return (
    <>
      <DueJobs />
      <TopBar who="MarketBVI team" />
      {children}
      <BottomTabs
        tabs={[
          { href: "/team", label: "Orders", icon: "box", exact: true },
          { href: "/team/todo", label: "To do", icon: "list", badge: todo },
          { href: "/team/day", label: "Delivery day", icon: "boat" },
          { href: "/team/pay", label: "Pay day", icon: "pay", badge: charges.filter((c) => c.status === "failed").length },
          ...(dataSource === "supabase" ? [{ href: "/team/messages", label: "Messages", icon: "chat" as const, badge: unread }] : []),
        ]}
      />
    </>
  );
}

/** Unread replies to the alert number (live app only), checked every minute and when the screen comes back. */
function useUnreadMessages(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (dataSource !== "supabase") return;
    const check = () =>
      fetch("/api/messages?count=1")
        .then((r) => (r.ok ? r.json() : null))
        .then((b) => b && setN(b.unread))
        .catch(() => {});
    check();
    const t = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return n;
}
