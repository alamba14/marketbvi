"use client";
import { useMemo } from "react";
import { useNow } from "@/state/useNow";
import { useSession } from "@/state/stores";
import { useRepo } from "@/state/useRepo";
import { buildTasks, type TeamData } from "./tasks";

/** Everything the order desk screens need, plus the task list. */
export function useTeam() {
  const session = useSession((s) => s.session);
  const now = useNow();
  const { data: vos = [], loading } = useRepo((r) => r.listAllVendorOrders(), []);
  const { data: orders = [] } = useRepo((r) => r.listAllOrders(), []);
  const { data: vendors = [] } = useRepo((r) => r.listVendors(), []);
  const { data: props = [] } = useRepo((r) => r.listProperties(), []);
  const { data: problems = [] } = useRepo((r) => r.listProblems(), []);
  const { data: charges = [] } = useRepo((r) => r.listCardCharges(), []);
  const { data: runs = [] } = useRepo((r) => r.listPaymentRuns(), []);
  const data: TeamData = { vos, orders, vendors, props, problems, charges, runs, now };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tasks = useMemo(() => buildTasks(data), [vos, orders, vendors, props, problems, charges, runs, now]);
  const propName = (id: string) => (props.find((p) => p.id === id)?.name ?? id).replace("Rosewood ", "");
  const actor = { who: `MarketBVI · ${session?.userName ?? ""}` };
  return { ...data, tasks, loading, propName, actor, ctx: { actor, now, vendors, propName } };
}
