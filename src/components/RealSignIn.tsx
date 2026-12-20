"use client";
// Real sign-in (NEXT_PUBLIC_DATA_SOURCE=supabase): Google first, email + password as a fallback (Supabase Auth),
// then pick a role. Anyone can sign in with Google, but they see nothing until a MarketBVI admin gives them a role
// (Team → People).
import { IslandMap } from "@/components/IslandMap";
import { Logo } from "@/components/TopBar";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { getRepo } from "@/data/repo";
import type { Property, Session, Vendor } from "@/domain/types";
import { lastEmail, rememberLogin } from "@/lib/rememberLogin";
import { supabaseBrowser } from "@/lib/supabase";
import type { Membership } from "@/server/permissions";
import { ROLE_LABEL } from "@/domain/roles";
import { ContactUs } from "@/components/ContactUs";
import { useSession } from "@/state/stores";
import { Button, Card, Chevron, Screen } from "./ui";

/** One choice per place: a hotel or restaurant, a vendor, MarketBVI, or the driver's run — with every role held there. */
export interface Place {
  key: string;
  propertyId?: string;
  vendorId?: string;
  driver?: boolean;
  roles: Membership["role"][];
}
export function placesOf(ms: Membership[]): Place[] {
  const out = new Map<string, Place>();
  for (const m of ms) {
    const key = m.propertyId
      ? `p:${m.propertyId}`
      : m.vendorId
        ? `v:${m.vendorId}`
        : m.role === "driver"
          ? "driver"
          : "team";
    const p = out.get(key) ?? {
      key,
      propertyId: m.propertyId ?? undefined,
      vendorId: m.vendorId ?? undefined,
      driver: key === "driver",
      roles: [],
    };
    p.roles.push(m.role);
    out.set(key, p);
  }
  return [...out.values()];
}

export function toSession(
  p: Place,
  name: string,
): { session: Session; home: string } {
  const roles = p.roles;
  if (p.propertyId)
    return {
      session: {
        kind: "buyer",
        userName: name,
        propertyId: p.propertyId,
        roles,
      },
      home: "/buyer",
    };
  if (p.vendorId)
    return {
      session: { kind: "vendor", userName: name, vendorId: p.vendorId, roles },
      home: "/vendor",
    };
  if (p.driver)
    return {
      session: { kind: "driver", userName: name, roles },
      home: "/driver",
    };
  return { session: { kind: "team", userName: name, roles }, home: "/team" };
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
  const [me, setMe] = useState<{
    name: string;
    memberships: Membership[];
  } | null>(null);
  const [names, setNames] = useState<{
    properties: Property[];
    vendors: Vendor[];
  }>({ properties: [], vendors: [] });
  const [emailOpen, setEmailOpen] = useState(false);
  // "/?email=1" (from the invite page's "No Google?" link) opens the email form straight away.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("email") === "1") setEmailOpen(true);
    // Signed in with a password on this phone before: the email form opens with their email filled in.
    const last = lastEmail();
    if (last) {
      setEmail(last);
      setEmailOpen(true);
    }
  }, []);

  // Back from Google after scanning a QR invite: return to the invite to finish joining. Only when Google actually
  // signed them in — someone who gave up on Google (no Google account) must stay here and sign in with email.
  useEffect(() => {
    const pending = localStorage.getItem("mbvi-invite");
    if (!pending) return;
    // Google sent back an error, or they chose email: forget the invite, so they're never stuck in a loop.
    if (/error|email=1/.test(window.location.search + window.location.hash)) {
      localStorage.removeItem("mbvi-invite");
      return;
    }
    supabaseBrowser()
      .then((s) => s.auth.getUser())
      .then(({ data }) => {
        if (data.user) router.replace(`/join/${pending}`);
        else localStorage.removeItem("mbvi-invite");
      });
  }, [router]);

  useEffect(() => {
    // Google or Supabase send people back here with the reason in the address (query or #hash).
    const q = new URLSearchParams(window.location.search);
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const why =
      q.get("error_description") ??
      h.get("error_description") ??
      q.get("error") ??
      h.get("error");
    if (why)
      setError(
        `Google sign-in didn't work: ${why.replace(/\+/g, " ")}. Ask the MarketBVI team to check the Google setup, or sign in with email.`,
      );
    else if (q.get("signin") === "failed")
      setError("Google sign-in didn't finish. Try again.");
  }, []);

  async function google() {
    setError(null);
    const { error } = await (await supabaseBrowser()).auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error)
      setError("Google sign-in isn't switched on yet. Use your email for now.");
  }

  const go = useCallback(
    (m: Place, name: string) => {
      const { session, home } = toSession(m, name);
      signIn(session);
      router.push(home);
    },
    [router, signIn],
  );

  const loadMe = useCallback(async () => {
    const res = await fetch("/api/me");
    if (!res.ok) return false;
    const body = (await res.json()) as {
      name: string;
      memberships: Membership[];
    };
    const places = placesOf(body.memberships);
    if (places.length === 1) {
      go(places[0], body.name);
      return true;
    }
    if (body.memberships.length) {
      const [properties, vendors] = await Promise.all([
        getRepo().listProperties(),
        getRepo().listVendors(),
      ]);
      setNames({ properties, vendors });
    }
    setMe(body);
    return true;
  }, [go]);

  useEffect(() => {
    supabaseBrowser()
      .then((s) => s.auth.getUser())
      .then(({ data }) => data.user && loadMe());
  }, [loadMe]);

  async function submit() {
    setBusy(true);
    setError(null);
    setInfo(null);
    const { error } = await (await supabaseBrowser()).auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      setError(
        /rate|too many/i.test(error.message)
          ? "Too many tries. Wait 15 minutes, then try again."
          : "That email and password don't match.",
      );
      setBusy(false);
      return;
    }
    await rememberLogin(email, password);
    if (!(await loadMe()))
      setError("Signed in, but we couldn't load your account. Try again.");
    setBusy(false);
  }

  async function forgot() {
    setError(null);
    if (!email.trim()) return setError("Enter your email first.");
    await (await supabaseBrowser()).auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset`,
    });
    // Same message whether or not the email exists (brief E1-3).
    setInfo(
      "If that email has an account, we've sent a link to set a new password. It works for 30 minutes.",
    );
  }

  return (
    <Screen className="pt-6">
      <div className="mb-6">
        <Logo />
        <h1 className="mt-7 text-[36px] leading-[1.04] font-bold tracking-[-0.025em]">
          Every vendor, one cart.
        </h1>
        <p className="mt-2 text-[16px] text-mist">
          Sign in to order, confirm, deliver and get paid.
        </p>
        <IslandMap
          legs={[
            {
              route: "speedys_gun_creek",
              at: "departed",
              propertyId: "saba-rock",
            },
            { route: "barge", at: "departed", propertyId: "little-dix" },
          ]}
        />
      </div>

      {me ? (
        <>
          <h2 className="mb-2 text-lg font-bold">
            Hi {me.name.split(/[ @]/)[0]}
            {me.memberships.length ? ", continue as" : ""}
          </h2>
          {me.memberships.length === 0 && (
            <Card>
              <p className="font-semibold">
                You&rsquo;re signed in. Access comes next.
              </p>
              <p className="mt-1 text-[15px] text-mist">
                Ask the MarketBVI order desk to give you access. They&rsquo;ll
                see your name in People and pick your hotel, restaurant or
                vendor. Then sign in again.
              </p>
            </Card>
          )}
          {me.memberships.length === 0 && <ContactUs className="mt-3" context={`please give ${me.name} access`} />}
          <div className="grid gap-2">
            {placesOf(me.memberships).map((m) => {
              const where = m.propertyId
                ? names.properties.find((p) => p.id === m.propertyId)?.name
                : m.vendorId
                  ? names.vendors.find((v) => v.id === m.vendorId)?.name
                  : m.driver
                    ? "Driver's run"
                    : "MarketBVI";
              return (
                <button
                  key={m.key}
                  onClick={() => go(m, me.name)}
                  className="flex min-h-14 items-center justify-between rounded-card bg-white px-4 py-3 text-left"
                >
                  <span>
                    <span className="block font-semibold">
                      {where ?? m.propertyId ?? m.vendorId}
                    </span>
                    <span className="text-sm text-mist">
                      {m.roles.map((r) => ROLE_LABEL[r]).join(" · ")}
                    </span>
                  </span>
                  <Chevron />
                </button>
              );
            })}
          </div>
          <button
            onClick={() =>
              supabaseBrowser()
                .then((s) => s.auth.signOut())
                .then(() => setMe(null))
            }
            className="mt-6 text-sm font-semibold text-palm"
          >
            Sign out
          </button>
        </>
      ) : (
        <>
          <button
            onClick={google}
            className="flex min-h-14 w-full items-center justify-center gap-3 rounded-[18px] bg-white text-[17px] font-semibold shadow-[0_1px_0_var(--color-line)]"
          >
            <svg width={20} height={20} viewBox="0 0 48 48" aria-hidden>
              <path
                fill="#FFC107"
                d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
              />
              <path
                fill="#FF3D00"
                d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
              />
              <path
                fill="#4CAF50"
                d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
              />
              <path
                fill="#1976D2"
                d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
              />
            </svg>
            Continue with Google
          </button>
          {error && !emailOpen && (
            <>
              <p className="mt-2 text-sm font-semibold text-coral">{error}</p>
              <ContactUs className="mt-3" context={`I can't sign in: ${error}`} />
            </>
          )}
          {!emailOpen ? (
            <button
              onClick={() => setEmailOpen(true)}
              className="mt-3 min-h-11 w-full text-center text-[15px] font-semibold text-palm underline underline-offset-[3px]"
            >
              Sign in with email instead
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
              className="mt-4 space-y-3"
            >
              <label className="block">
                <span className="text-sm font-semibold">Email</span>
                <input
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 h-12 w-full rounded-2xl bg-white px-3 text-[16px] outline-none outline-mango"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold">Password</span>
                <div className="mt-1 flex gap-2">
                  <input
                    type={show ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-12 flex-1 rounded-2xl bg-white px-3 text-[16px] outline-none outline-mango"
                  />
                  <button
                    type="button"
                    onClick={() => setShow(!show)}
                    className="min-h-12 rounded-2xl bg-white px-3 text-sm font-semibold"
                  >
                    {show ? "Hide" : "Show"}
                  </button>
                </div>
                {error && (
                  <span className="mt-1 block text-sm font-semibold text-coral">
                    {error}
                  </span>
                )}
              </label>
              <Button
                full
                type="submit"
                disabled={busy || !email || !password}
                className="h-14 text-base"
              >
                {busy ? "Signing in…" : "Sign in"}
              </Button>
              <button
                type="button"
                onClick={forgot}
                className="text-sm font-semibold text-palm"
              >
                Forgot password?
              </button>
              {info && <p className="text-sm text-mist">{info}</p>}
            </form>
          )}
        </>
      )}
    </Screen>
  );
}
