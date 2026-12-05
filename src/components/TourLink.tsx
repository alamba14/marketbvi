"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { inTour } from "@/lib/supabase";
import { Icon } from "./Icon";
import { cx } from "./ui";

/** "See how an order moves" — opens the walkthrough for the signed-in role (src/app/tour). */
export function TourLink({ className }: { className?: string }) {
  const [hide, setHide] = useState(false);
  useEffect(() => setHide(inTour()), []); // already in the walkthrough
  if (hide) return null;
  return (
    <Link
      href="/tour"
      className={cx("flex min-h-12 items-center gap-2.5 rounded-2xl bg-white px-4 text-[15px] font-semibold text-palm", className)}
    >
      <Icon name="map" size={18} />
      <span className="flex-1">See how an order moves, step by step</span>
      <Icon name="chev" size={16} />
    </Link>
  );
}
