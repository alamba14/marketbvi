"use client";
// "How an order moves": goes straight to the first real screen of the walkthrough (src/components/demo/tour.ts),
// told for the viewer's role. /tour?role=driver&step=6 opens another role or step.
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { goToStep } from "@/components/demo/tour";
import { ROLE_LABEL } from "@/domain/roles";
import type { Role, Session } from "@/domain/types";
import { useHydrated, useSession } from "@/state/stores";

const DEFAULT_ROLE: Record<Session["kind"], Role> = { buyer: "chef", vendor: "vendor_admin", team: "order_desk", driver: "driver" };

export default function TourPage() {
  return (
    <Suspense>
      <Start />
    </Suspense>
  );
}

function Start() {
  const hydrated = useHydrated();
  const session = useSession((s) => s.session);
  const params = useSearchParams();
  const router = useRouter();
  const started = useRef(false);
  useEffect(() => {
    if (!hydrated || started.current) return;
    started.current = true;
    const asked = params.get("role") as Role | null;
    const role = asked && asked in ROLE_LABEL ? asked : (session?.roles?.[0] ?? (session ? DEFAULT_ROLE[session.kind] : "chef"));
    goToStep(Math.max(0, Number(params.get("step")) || 0), role, (path) => router.replace(path));
  }, [hydrated, session, params, router]);
  return <p className="mt-24 text-center font-semibold text-mist">Opening the example…</p>;
}
