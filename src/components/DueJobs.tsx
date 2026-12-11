"use client";
// Stand-in for server scheduled jobs while we run on dummy data: every 30 s,
// apply anything that is due (today: the no-answer rule). With Supabase this moves
// to a scheduled function and this component is deleted.
import { useEffect } from "react";
import { getRepo } from "@/data/repo";
import { activeSource } from "@/lib/supabase";

export function DueJobs() {
  useEffect(() => {
    if (activeSource() === "supabase") return; // the server's scheduled job (/api/cron/due) does this
    const run = () => getRepo().runDueJobs(new Date());
    run();
    const t = setInterval(run, 30_000);
    return () => clearInterval(t);
  }, []);
  return null;
}
