"use client";
// Demo sign-in. Replaced by Supabase Auth (email/mobile + password, 2-step) after the flows work.
import { useRouter } from "next/navigation";
import { demoUsers, properties, vendors } from "@/data/mock/seed";
import { useSession } from "@/state/stores";
import { Card, Screen } from "@/components/ui";
import { getRepo } from "@/data/repo";

export default function SignIn() {
  const router = useRouter();
  const signIn = useSession((s) => s.signIn);

  return (
    <Screen className="pt-10">
      <div className="mb-8">
        <p className="font-display text-4xl font-bold">
          Market<span className="text-coral">BVI</span>
        </p>
        <p className="mt-2 text-lg text-ink/70">Every Tortola vendor, one cart. Pick the day — we plan the boat.</p>
      </div>

      <h2 className="mb-2 text-lg font-bold">I&rsquo;m ordering for</h2>
      <div className="grid gap-2">
        {properties.map((p) => (
          <button
            key={p.id}
            onClick={() => {
              signIn({ kind: "buyer", propertyId: p.id, userName: demoUsers.buyer[p.id] });
              router.push("/buyer/shop");
            }}
            className="flex items-center justify-between rounded-2xl border border-line bg-white px-4 py-3 text-left active:scale-[0.99]"
          >
            <span>
              <span className="block font-semibold">{p.name}</span>
              <span className="text-sm text-ink/60">
                {p.area === "north_sound" ? "North Sound · Gun Creek" : "The Valley · Spanish Town"}
                {p.bargeDays.length > 0 && " · own barge"}
              </span>
            </span>
            <span className="text-palm">→</span>
          </button>
        ))}
      </div>

      <h2 className="mt-8 mb-2 text-lg font-bold">I&rsquo;m a vendor</h2>
      <div className="grid grid-cols-2 gap-2">
        {vendors.map((v) => (
          <button
            key={v.id}
            onClick={() => {
              signIn({ kind: "vendor", vendorId: v.id, userName: demoUsers.vendor[v.id] });
              router.push("/vendor");
            }}
            className="rounded-2xl border border-line bg-white px-4 py-3 text-left font-semibold active:scale-[0.99]"
          >
            {v.name}
          </button>
        ))}
      </div>

      <h2 className="mt-8 mb-2 text-lg font-bold">MarketBVI team</h2>
      <button
        onClick={() => {
          signIn({ kind: "team", userName: "Order desk, Kay" });
          router.push("/team");
        }}
        className="w-full rounded-2xl bg-ink px-4 py-3 text-left font-semibold text-white active:scale-[0.99]"
      >
        Order desk →
      </button>
      <button
        onClick={() => {
          signIn({ kind: "driver", userName: "Driver, Leroy" });
          router.push("/driver");
        }}
        className="mt-2 w-full rounded-2xl border border-line bg-white px-4 py-3 text-left font-semibold active:scale-[0.99]"
      >
        Driver (Spanish Town → Gun Creek) →
      </button>

      <Card className="mt-8 bg-sand/50 text-sm text-ink/70">
        Prototype with dummy data. Orders are saved in this browser only.{" "}
        <button className="font-semibold text-coral underline" onClick={() => getRepo().resetDemo()}>
          Reset demo orders
        </button>
      </Card>
    </Screen>
  );
}
