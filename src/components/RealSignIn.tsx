"use client";
// Real sign-in (NEXT_PUBLIC_DATA_SOURCE=supabase): email + password (Supabase Auth), then pick a role.
// Accounts are created by MarketBVI at the setup visit (docs/SUPABASE_SETUP.md); there is no public sign-up yet.
import { IslandMap } from "@/components/IslandMap";
import { Logo } from "@/components/TopBar";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { getRepo } from "@/data/repo";
import type { Property, Session, Vendor } from "@/domain/types";
import { supabaseBrowser } from "@/lib/supabase";
import type { Membership } from "@/server/permissions";
import { useSession } from "@/state/stores";
import { Button, Card, Screen } from "./ui";

const roleLabel: Record<Membership["role"], string> = {
  chef: "Chef", purchasing: "Purchasing", accounts: "Accounts", owner: "Owner / GM", receiver: "Receiving",
  vendor_admin: "Vendor", vendor_staff: "Packing", order_desk: "Order desk", account_manager: "Account manager", admin: "Admin", driver: "Driver",
};

export function toSession(m: Membership, name: string): { session: Session; home: string } {
  if (m.propertyId) return { session: { kind: "buyer", userName: name, propertyId: m.propertyId }, home: "/buyer" };
  if (m.vendorId) return { session: { kind: "vendor", userName: name, vendorId: m.vendorId }, home: "/vendor" };
  if (m.role === "driver") return { session: { kind: "driver", userName: name }, home: "/driver" };
  return { session: { kind: "team", userName: name }, home: "/team" };
}

export function RealSignIn() {
  const router = useRouter();
  const signIn = useSession((s) => s.signIn);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<{ name: string; memberships: Membership[] } | null>(null);
  const [names, setNames] = useState<{ properties: Property[]; vendors: Vendor[] }>({ properties: [], vendors: [] });

  const go = useCallback(
    (m: Membership, name: string) => {
      const { session, home } = toSession(m, name);
      signIn(session);
      router.push(home);
    },
    [router, signIn],
  );

  const loadMe = useCallback(async () => {
    const res = await fetch("/api/me");
    if (!res.ok) return false;
    const body = (await res.json()) as { name: string; memberships: Membership[] };
    if (body.memberships.length === 1) {
      go(body.memberships[0], body.name);
      return true;
    }
    const [properties, vendors] = await Promise.all([getRepo().listProperties(), getRepo().listVendors()]);
    setNames({ properties, vendors });
    setMe(body);
    return true;
  }, [go]);

  useEffect(() => {
    supabaseBrowser().auth.getUser().then(({ data }) => data.user && loadMe());
  }, [loadMe]);

  async function submit() {
    setBusy(true);
    setError(null);
    setInfo(null);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setError(/rate|too many/i.test(error.message) ? "Too many tries. Wait 15 minutes, then try again." : "That email and password don't match.");
      setBusy(false);
      return;
    }
    if (!(await loadMe())) setError("Signed in, but we couldn't load your account. Try again.");
    setBusy(false);
  }

  async function forgot() {
    setError(null);
    if (!email.trim()) return setError("Enter your email first.");
    await supabaseBrowser().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset` });
    // Same message whether or not the email exists (brief E1-3).
    setInfo("If that email has an account, we've sent a link to set a new password. It works for 30 minutes.");
  }

  return (
    <Screen className="pt-6">
      <div className="mb-6">
        <Logo />
        <h1 className="mt-7 text-[36px] leading-[1.04] font-bold tracking-[-0.025em]">Every Tortola vendor, one cart.</h1>
        <p className="mt-2 text-[16px] text-mist">Sign in to order, confirm, deliver and get paid.</p>
        <IslandMap legs={[{ route: "speedys_gun_creek", at: "departed", propertyId: "saba-rock" }, { route: "barge", at: "departed", propertyId: "little-dix" }]} />
      </div>

      {me ? (
        <>
          <h2 className="mb-1 text-lg font-bold">Hi {me.name.split(/[ @]/)[0]}, continue as</h2>
          {me.memberships.length === 0 && (
            <Card className="text-mist">Your account isn&rsquo;t linked to a property or vendor yet. MarketBVI will set this up at your setup visit.</Card>
          )}
          <div className="grid gap-2">
            {me.memberships.map((m, i) => {
              const where = m.propertyId ? names.properties.find((p) => p.id === m.propertyId)?.name : m.vendorId ? names.vendors.find((v) => v.id === m.vendorId)?.name : "MarketBVI";
              return (
                <button key={i} onClick={() => go(m, me.name)} className="flex items-center justify-between rounded-card bg-white px-4 py-3 text-left">
                  <span>
                    <span className="block font-semibold">{where ?? m.propertyId ?? m.vendorId}</span>
                    <span className="text-sm text-mist">{roleLabel[m.role]}</span>
                  </span>
                  <span className="text-palm">→</span>
                </button>
              );
            })}
          </div>
          <button onClick={() => supabaseBrowser().auth.signOut().then(() => setMe(null))} className="mt-6 text-sm font-semibold text-palm">
            Sign out
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-3"
        >
          <label className="block">
            <span className="text-sm font-semibold">Email</span>
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 h-12 w-full rounded-2xl bg-white px-3 text-[16px] outline-none outline-mango" />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Password</span>
            <div className="mt-1 flex gap-2">
              <input type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 flex-1 rounded-2xl bg-white px-3 text-[16px] outline-none outline-mango" />
              <button type="button" onClick={() => setShow(!show)} className="min-h-12 rounded-2xl bg-white px-3 text-sm font-semibold">
                {show ? "Hide" : "Show"}
              </button>
            </div>
            {error && <span className="mt-1 block text-sm font-semibold text-coral">{error}</span>}
          </label>
          <Button full type="submit" disabled={busy || !email || !password} className="h-14 text-base">
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          <button type="button" onClick={forgot} className="text-sm font-semibold text-palm">
            Forgot password?
          </button>
          {info && <p className="text-sm text-mist">{info}</p>}
        </form>
      )}
    </Screen>
  );
}
