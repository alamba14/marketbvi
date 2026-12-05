"use client";
import { inTour } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { DueJobs } from "@/components/DueJobs";
import { OutboxBanner, OutboxSync } from "@/components/Outbox";
import { TopBar } from "@/components/TopBar";
import { useHydrated, useSession } from "@/state/stores";

export default function DriverLayout({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const session = useSession((s) => s.session);
  const router = useRouter();
  useEffect(() => {
    if (hydrated && session?.kind !== "driver" && !inTour()) router.replace("/"); // the walkthrough switches screens itself
  }, [hydrated, session, router]);
  if (!hydrated || session?.kind !== "driver") return null;
  return (
    <>
      <DueJobs />
      <OutboxSync />
      <TopBar />
      <OutboxBanner />
      {children}
    </>
  );
}
