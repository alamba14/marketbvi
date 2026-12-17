"use client";
// The tutorial video for vendors or kitchens (founder 17/12), opened from "Watch how it works" next to
// "How an order moves". The walkthrough on the real screens stays one tap away.
import { useParams, useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { HOW_VIDEOS, type HowVideo } from "@/components/TourLink";
import { ButtonLink, Empty, Screen } from "@/components/ui";

export default function Watch() {
  const { who } = useParams<{ who: string }>();
  const router = useRouter();
  const v = HOW_VIDEOS[who as HowVideo];
  if (!v) return <Screen><Empty title="Video not found" /></Screen>;
  return (
    <Screen>
      <button onClick={() => router.back()} className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm">
        <Icon name="back" size={20} /> Back
      </button>
      <h1 className="mt-1 font-display text-[26px] leading-tight font-bold">{v.title}</h1>
      <p className="mt-1 text-[14.5px] text-mist">{v.length}, with sound. Every step on the real screens.</p>
      <video
        className="mt-3 aspect-[9/16] w-full rounded-card bg-sea"
        src={v.src}
        poster={v.poster}
        controls
        playsInline
        preload="metadata"
      />
      <ButtonLink href="/tour" variant="secondary" full className="mt-3">
        Try it yourself on the real screens
      </ButtonLink>
      <p className="mt-3 text-center text-[13.5px] text-mist">Questions? Tap MarketBVI Support in the menu.</p>
    </Screen>
  );
}
