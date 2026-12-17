"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { inTour } from "@/lib/supabase";
import { Icon } from "./Icon";
import { cx } from "./ui";

/** The tutorial videos (founder 17/12), served from public/videos: narrated, about 1½ minutes each. */
export const HOW_VIDEOS = {
  vendors: { title: "How an order moves, for vendors", src: "/videos/how-it-works-vendors.mp4", poster: "/videos/how-it-works-vendors.jpg", length: "1½ min" },
  kitchens: { title: "How ordering works, for kitchens", src: "/videos/how-it-works-kitchens.mp4", poster: "/videos/how-it-works-kitchens.jpg", length: "1 min" },
} as const;
export type HowVideo = keyof typeof HOW_VIDEOS;

/**
 * "How an order moves": the walkthrough for the signed-in role (src/app/tour), and, where there is one for this
 * role, the short tutorial video above it (src/app/watch).
 */
export function TourLink({ className, video }: { className?: string; video?: HowVideo }) {
  const [hide, setHide] = useState(false);
  useEffect(() => setHide(inTour()), []); // already in the walkthrough
  if (hide) return null;
  const row = "flex min-h-12 items-center gap-2.5 px-4 text-[15px] font-semibold text-palm";
  return (
    <div className={cx("overflow-hidden rounded-2xl bg-white", className)}>
      {video && (
        <Link href={`/watch/${video}`} className={cx(row, "border-b border-line")}>
          <Icon name="play" size={18} />
          <span className="flex-1">Watch how it works</span>
          <span className="text-[13px] font-normal text-mist">{HOW_VIDEOS[video].length}</span>
          <Icon name="chev" size={16} />
        </Link>
      )}
      <Link href="/tour" className={row}>
        <Icon name="map" size={18} />
        <span className="flex-1">How an order moves</span>
        <Icon name="chev" size={16} />
      </Link>
    </div>
  );
}
