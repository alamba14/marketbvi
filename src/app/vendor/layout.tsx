"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BottomTabs } from "@/components/BottomTabs";
import { DueJobs } from "@/components/DueJobs";
import { TopBar } from "@/components/TopBar";
import { useHydrated, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function VendorLayout({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const session = useSession((s) => s.session);
  const router = useRouter();
  const vendorId = session?.vendorId ?? "";
  const { data: queue = [] } = useRepo((r) => (vendorId ? r.listVendorOrders(vendorId) : Promise.resolve([])), [vendorId]);

  useEffect(() => {
    if (hydrated && session?.kind !== "vendor") router.replace("/");
  }, [hydrated, session, router]);

  if (!hydrated || session?.kind !== "vendor") return null;

  return (
    <>
      <DueJobs />
      <TopBar />
      {children}
      <BottomTabs
        tabs={[
          { href: "/vendor", label: "Today", icon: "box", exact: true, badge: queue.filter((v) => v.status === "sent").length },
          { href: "/vendor/on-the-way", label: "On the way", icon: "map" },
          { href: "/vendor/payments", label: "Payments", icon: "pay" },
        ]}
      />
    </>
  );
}
