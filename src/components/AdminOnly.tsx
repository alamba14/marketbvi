"use client";
// Admin screens (People and access, Catalog import, Texts sent): other team roles see why, before any two-step setup.
import { Card, Screen, Title } from "@/components/ui";
import { useCan } from "@/state/useCan";

export function AdminOnly({ children }: { children: React.ReactNode }) {
  const admin = useCan("admin");
  if (admin) return <>{children}</>;
  return (
    <Screen>
      <Title>Admins only</Title>
      <Card className="text-mist">This screen is for MarketBVI admins. Ask an admin if you need a change here.</Card>
    </Screen>
  );
}
