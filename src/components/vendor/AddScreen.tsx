"use client";
// The frame every Products → + screen shares: a back link, a title, and the live-app check.
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Card, Screen, Title } from "@/components/ui";
import { dataSource } from "@/lib/supabase";

export function AddScreen({ back, backLabel, title, sub, children }: { back: string; backLabel: string; title: string; sub?: string; children: ReactNode }) {
  return (
    <Screen>
      <Link href={back} className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> {backLabel}
      </Link>
      <Title size="md" sub={sub}>
        {title}
      </Title>
      {dataSource !== "supabase" ? <Card className="text-mist">On the live app, vendors add and update their products here.</Card> : children}
    </Screen>
  );
}
