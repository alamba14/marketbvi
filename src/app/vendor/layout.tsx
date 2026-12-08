"use client";
import { inTour } from "@/lib/supabase";
import { usePathname, useRouter } from "next/navigation";
import { can } from "@/domain/roles";
import { rolesOf } from "@/state/useCan";
import { useEffect } from "react";
import { BottomTabs } from "@/components/BottomTabs";
import { DueJobs } from "@/components/DueJobs";
import { TopBar } from "@/components/TopBar";
import { useHydrated, useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";

export default function VendorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hydrated = useHydrated();
  const session = useSession((s) => s.session);
  const router = useRouter();
  const vendorId = session?.vendorId ?? "";
  const { data: queue = [] } = useRepo(
    (r) => (vendorId ? r.listVendorOrders(vendorId) : Promise.resolve([])),
    [vendorId],
  );

  const path = usePathname();
  const office = can(rolesOf(session), "vendorOffice");
  const blocked = !office && path.startsWith("/vendor/payments"); // packing staff: no credits or payments

  useEffect(() => {
    if (hydrated && session?.kind !== "vendor" && !inTour()) router.replace("/"); // the walkthrough switches screens itself
    else if (hydrated && blocked && !inTour()) router.replace("/vendor");
  }, [hydrated, session, router, blocked]);

  if (!hydrated || session?.kind !== "vendor" || blocked) return null;

  return (
    <>
      <DueJobs />
      <TopBar />
      {children}
      <BottomTabs
        tabs={[
          {
            href: "/vendor",
            label: "Today",
            icon: "box",
            exact: true,
            badge: queue.filter((v) => v.status === "sent").length,
          },
          { href: "/vendor/on-the-way", label: "On the way", icon: "map" },
          { href: "/vendor/products", label: "Products", icon: "list" },
          ...(office
            ? [
                {
                  href: "/vendor/payments",
                  label: "Payments",
                  icon: "pay" as const,
                },
              ]
            : []),
        ]}
      />
    </>
  );
}
