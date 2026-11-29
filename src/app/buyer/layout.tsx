"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BottomTabs } from "@/components/BottomTabs";
import { DueJobs } from "@/components/DueJobs";
import { useCart, useHydrated, useSession } from "@/state/stores";

export default function BuyerLayout({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const session = useSession((s) => s.session);
  const router = useRouter();
  const propertyId = session?.propertyId ?? "";
  const cartCount = useCart((s) => s.carts[propertyId]?.lines.length ?? 0);

  useEffect(() => {
    if (hydrated && session?.kind !== "buyer") router.replace("/");
  }, [hydrated, session, router]);

  if (!hydrated || session?.kind !== "buyer") return null;

  return (
    <>
      <DueJobs />
      {children}
      <BottomTabs
        tabs={[
          { href: "/buyer", label: "Home", icon: "⌂", exact: true },
          { href: "/buyer/shop", label: "Shop", icon: "🛒" },
          { href: "/buyer/cart", label: "Your order", icon: "🧾", badge: cartCount },
          { href: "/buyer/orders", label: "Orders", icon: "⛴" },
          { href: "/buyer/pay", label: "Pay", icon: "💵" },
        ]}
      />
    </>
  );
}
