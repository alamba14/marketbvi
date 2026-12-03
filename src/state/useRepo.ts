"use client";
import { useCallback, useEffect, useState } from "react";
import { getRepo, type MarketRepo } from "@/data/repo";

/** Load something from the repo and reload whenever data changes. */
export function useRepo<T>(load: (repo: MarketRepo) => Promise<T>, deps: unknown[]): { data: T | undefined; loading: boolean } {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(() => load(getRepo()).then((d) => { setData(d); setLoading(false); }).catch(() => { /* no signal or refused: keep what's shown */ }), deps);
  useEffect(() => {
    run();
    return getRepo().subscribe(run);
  }, [run]);
  return { data, loading };
}
