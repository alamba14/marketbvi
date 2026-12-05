"use client";
import { inTour } from "@/lib/supabase";
import { usePathname, useRouter } from "next/navigation";
import { can } from "@/domain/roles";
import { rolesOf } from "@/state/useCan";
import { useEffect } from "react";
import { BottomTabs } from "@/components/BottomTabs";
import { DueJobs } from "@/components/DueJobs";
import { OutboxBanner, OutboxSync } from "@/components/Outbox";
import { TopBar } from "@/components/TopBar";
import { useRepo } from "@/state/useRepo";
import { useCart, useHydrated, useSession } from "@/state/stores";

export default function BuyerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hydrated = useHydrated();
  const session = useSession((s) => s.session);
  const router = useRouter();
  const propertyId = session?.propertyId ?? "";
  const { data: property } = useRepo(
    (r) => (propertyId ? r.getProperty(propertyId) : Promise.resolve(null)),
    [propertyId],
  );
  const cartCount = useCart((s) => s.carts[propertyId]?.lines.length ?? 0);

  const path = usePathname();
  const orders = can(rolesOf(session), "order");
  const money = can(rolesOf(session), "money");
  // Screens this role can't use on the live app go back to Home (the server refuses their calls anyway).
  const blocked =
    (!orders &&
      (path.startsWith("/buyer/shop") || path.startsWith("/buyer/cart"))) ||
    (!money && path.startsWith("/buyer/pay"));

  useEffect(() => {
    if (hydrated && session?.kind !== "buyer" && !inTour()) router.replace("/"); // the walkthrough switches screens itself
    else if (hydrated && blocked && !inTour()) router.replace("/buyer");
  }, [hydrated, session, router, blocked]);

  if (!hydrated || session?.kind !== "buyer" || blocked) return null;

  return (
    <>
      <DueJobs />
      <OutboxSync />
      <TopBar who={property?.name.replace("Rosewood ", "")} />
      <OutboxBanner />
      {children}
      <BottomTabs
        tabs={[
          { href: "/buyer", label: "Home", icon: "home" as const, exact: true },
          ...(orders
            ? [
                { href: "/buyer/shop", label: "Shop", icon: "shop" as const },
                {
                  href: "/buyer/cart",
                  label: "Your order",
                  icon: "cart" as const,
                  badge: cartCount,
                },
              ]
            : []),
          { href: "/buyer/orders", label: "Orders", icon: "box" as const },
          ...(money
            ? [{ href: "/buyer/pay", label: "Pay", icon: "pay" as const }]
            : []),
        ]}
      />
    </>
  );
}
