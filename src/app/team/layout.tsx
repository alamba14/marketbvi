"use client";
import { inTour } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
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
        ]}
      />
    </>
  );
}
