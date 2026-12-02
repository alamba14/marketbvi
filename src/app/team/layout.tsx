"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BottomTabs } from "@/components/BottomTabs";
import { DueJobs } from "@/components/DueJobs";
import { TopBar } from "@/components/TopBar";
import { pendingCount } from "@/domain/answers";
import { useHydrated, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function TeamLayout({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const session = useSession((s) => s.session);
  const router = useRouter();
  const { data: all = [] } = useRepo((r) => r.listAllVendorOrders(), []);
  const { data: problems = [] } = useRepo((r) => r.listProblems(), []);
  const { data: charges = [] } = useRepo((r) => r.listCardCharges(), []);

  useEffect(() => {
    if (hydrated && session?.kind !== "team") router.replace("/");
  }, [hydrated, session, router]);

  if (!hydrated || session?.kind !== "team") return null;

  return (
    <>
      <DueJobs />
      <TopBar who="MarketBVI team" />
      {children}
      <BottomTabs
        tabs={[
          { href: "/team", label: "Tonight", icon: "moon", exact: true, badge: all.filter((v) => v.status === "sent" || pendingCount(v) > 0).length },
          { href: "/team/day", label: "Delivery day", icon: "boat" },
          { href: "/team/problems", label: "Problems", icon: "alert", badge: problems.filter((p) => p.status === "open").length },
          { href: "/team/pay", label: "Pay day", icon: "pay", badge: charges.filter((c) => c.status === "failed").length },
        ]}
      />
    </>
  );
}
