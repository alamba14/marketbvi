"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BottomTabs } from "@/components/BottomTabs";
import { useHydrated, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function TeamLayout({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const session = useSession((s) => s.session);
  const router = useRouter();
  const { data: all = [] } = useRepo((r) => r.listAllVendorOrders(), []);

  useEffect(() => {
    if (hydrated && session?.kind !== "team") router.replace("/");
  }, [hydrated, session, router]);

  if (!hydrated || session?.kind !== "team") return null;

  return (
    <>
      {children}
      <BottomTabs
        tabs={[
          { href: "/team", label: "Confirmations", icon: "☎", exact: true, badge: all.filter((v) => v.status === "sent").length },
          { href: "/team/later", label: "Orders by stage", icon: "⛴" },
        ]}
      />
    </>
  );
}
