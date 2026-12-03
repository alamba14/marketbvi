"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BottomTabs } from "@/components/BottomTabs";
import { DueJobs } from "@/components/DueJobs";
import { OutboxBanner, OutboxSync } from "@/components/Outbox";
import { TopBar } from "@/components/TopBar";
import { useRepo } from "@/state/useRepo";
import { useCart, useHydrated, useSession } from "@/state/stores";

export default function BuyerLayout({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const session = useSession((s) => s.session);
  const router = useRouter();
  const propertyId = session?.propertyId ?? "";
  const { data: property } = useRepo((r) => (propertyId ? r.getProperty(propertyId) : Promise.resolve(null)), [propertyId]);
  const cartCount = useCart((s) => s.carts[propertyId]?.lines.length ?? 0);

  useEffect(() => {
    if (hydrated && session?.kind !== "buyer") router.replace("/");
  }, [hydrated, session, router]);

  if (!hydrated || session?.kind !== "buyer") return null;

  return (
    <>
      <DueJobs />
      <OutboxSync />
      <TopBar who={property?.name.replace("Rosewood ", "")} />
      <OutboxBanner />
      {children}
      <BottomTabs
        tabs={[
          { href: "/buyer", label: "Home", icon: "home", exact: true },
          { href: "/buyer/shop", label: "Shop", icon: "shop" },
          { href: "/buyer/cart", label: "Your order", icon: "cart", badge: cartCount },
          { href: "/buyer/orders", label: "Orders", icon: "box" },
          { href: "/buyer/pay", label: "Pay", icon: "pay" },
        ]}
      />
    </>
  );
}
