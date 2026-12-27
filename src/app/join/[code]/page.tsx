"use client";
// The page an invite opens (QR or link): see what you're invited as, sign in with Google (or, with no Google account,
// create an email + password login right here), and you're in. When MarketBVI filled in their name and email
// (founder 26/12), it greets them and they only choose a password.
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ContactUs } from "@/components/ContactUs";
import { Logo } from "@/components/TopBar";
import { Button, Card, Title } from "@/components/ui";
import { ROLE_LABEL } from "@/domain/roles";
import { friendlyTime } from "@/domain/dates";
import { plannerSettings } from "@/domain/settings";
import type { Role } from "@/domain/types";
import { rememberLogin } from "@/lib/rememberLogin";
import { dataSource, supabaseBrowser } from "@/lib/supabase";
import { useSession } from "@/state/stores";

const PENDING_INVITE = "mbvi-invite"; // also read by the sign-in screen (RealSignIn)

/** One line on what this person will do in the app, in their own terms (a vendor never "orders from every vendor"). */
const WHAT_YOU_DO: Partial<Record<Role, string>> = {
  chef: "Order from every vendor in one cart, follow every box to the kitchen, one record of who owes whom.",
  vendor_admin: `Every hotel and restaurant order in one place: confirm by ${friendlyTime(plannerSettings.vendorConfirmBy)} the weekday before, drop the boxes off, follow each one to the kitchen, see when each kitchen pays you.`,
  vendor_staff: "See what to pack for each hotel and restaurant, confirm it, and mark the boxes dropped.",
  driver: "Your run for the day: collect at Spanish Town, hand each property its boxes at Gun Creek.",
};

type Info = { ok: true; role: Role; place: string; name?: string; email?: string; hasLogin?: boolean } | { ok: false; why: string };
const isGoogleMail = (e?: string) => !!e && /@(gmail|googlemail)\.com$/i.test(e);

export default function Join() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const signOutLocal = useSession((s) => s.signOut);
  const [info, setInfo] = useState<Info | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [state, setState] = useState<"idle" | "joining" | "joined" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const [own, setOwn] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [showPw, setShowPw] = useState(false);
  const [changeEmail, setChangeEmail] = useState(false);

  useEffect(() => {
    if (dataSource !== "supabase") return;
    fetch(`/api/invites/${encodeURIComponent(code)}`)
      .then((r) => {
        // Our server failed (not their signal): say so, and keep the invite to try again.
        if (!r.ok && r.status >= 500) throw new Error("server");
        return r.json();
      })
      .then((i: Info) => {
        if (!i.ok) localStorage.removeItem(PENDING_INVITE); // never send them back to a dead invite
        setInfo(i);
        if (i.ok) {
          // Filled in by MarketBVI: the form arrives ready, they only choose a password (Gmail: Google first).
          setForm((f) => ({ ...f, name: i.name ?? f.name, email: i.email ?? f.email }));
          if (i.email && !isGoogleMail(i.email)) setOwn(true);
        }
      })
      .catch((e: unknown) => {
        if (e instanceof Error && e.message === "server") return setInfo({ ok: false, why: "Something went wrong on our side. Try the link again in a few minutes, or message MarketBVI below." });
        localStorage.removeItem(PENDING_INVITE);
        setInfo({ ok: false, why: "No signal. Open the link again when you have signal." });
      });
    supabaseBrowser().then((s) => s.auth.getUser()).then(({ data }) => setSignedIn(!!data.user));
  }, [code]);

  // Back from Google for this invite: use it straight away. Already signed in before opening it: ask first (below).
  const [cameBack] = useState(() => typeof window !== "undefined" && localStorage.getItem(PENDING_INVITE) === code);
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    if (!signedIn || !info?.ok || state !== "idle" || !(cameBack || confirmed)) return;
    setState("joining");
    fetch(`/api/invites/${encodeURIComponent(code)}`, { method: "POST" })
      .then(async (r) => {
        const body = await r.json();
        localStorage.removeItem(PENDING_INVITE);
        if (!r.ok) throw new Error(body.error);
        setState("joined");
        signOutLocal(); // pick the new role on the next screen
        setTimeout(() => router.replace("/"), 1200);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Couldn't use this invite");
        setState("failed");
      });
  }, [signedIn, info, state, code, router, signOutLocal, cameBack, confirmed]);

  // No Google: create an email + password login with this invite (the server also gives the role), then sign in.
  const createLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setState("joining");
    try {
      const r = await fetch(`/api/invites/${encodeURIComponent(code)}/account`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      localStorage.removeItem(PENDING_INVITE);
      const { error } = await (await supabaseBrowser()).auth.signInWithPassword({ email: form.email.trim(), password: form.password });
      if (error) throw new Error("Your login is ready. Sign in with your email and password.");
      await rememberLogin(form.email, form.password, form.name);
      setState("joined");
      signOutLocal(); // pick the new role on the next screen
      setTimeout(() => router.replace("/"), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create your login");
      setState("idle");
    }
  };

  // Already has a MarketBVI login with the email on the invite: sign in with it, and the invite is used straight away.
  const signInAndJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setState("joining");
    const { error } = await (await supabaseBrowser()).auth.signInWithPassword({ email: form.email.trim(), password: form.password });
    if (error) {
      setError("That password didn't work. Try again, or sign in with Google if that's how you signed up.");
      return setState("idle");
    }
    await rememberLogin(form.email, form.password, form.name);
    setState("idle");
    setConfirmed(true);
    setSignedIn(true);
  };

  const google = async () => {
    localStorage.setItem(PENDING_INVITE, code); // the sign-in screen brings them back here
    const email = info?.ok ? info.email : undefined;
    const { error } = await (await supabaseBrowser()).auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback`, ...(email ? { queryParams: { login_hint: email } } : {}) },
    });
    if (error) setError(error.message);
  };

  if (dataSource !== "supabase")
    return (
      <main className="mx-auto max-w-md px-5 pt-6">
        <Logo />
        <Card className="mt-6 text-mist">Invites work on the live app. In the demo, pick a role on the sign-in screen.</Card>
      </main>
    );

  return (
    <main className="mx-auto w-full max-w-md px-5 pt-6 pb-16">
      <Logo />
      {!info ? (
        <p className="mt-10 text-center text-mist">Opening your invite…</p>
      ) : !info.ok ? (
        <>
          <Title>This invite can&rsquo;t be used</Title>
          <Card className="text-[15px]">{info.why}</Card>
          <ContactUs className="mt-3" context={`my invite ${code} doesn't work`} />
          <p className="mt-4 text-center">
            <Link href="/" className="font-semibold text-palm underline">Go to sign in</Link>
          </p>
        </>
      ) : (
        <>
          <Title kicker={info.name ? `${info.hasLogin ? "Welcome back" : "Welcome"}, ${info.name}` : "You're invited to MarketBVI"}>
            {ROLE_LABEL[info.role]} · {info.place}
          </Title>
          <p className="text-[15px] text-mist">{WHAT_YOU_DO[info.role] ?? WHAT_YOU_DO.chef}</p>
          {state === "joined" ? (
            <Card className="mt-4">
              <p className="font-semibold text-palm">✓ You&rsquo;re in. Opening MarketBVI…</p>
              <p className="mt-1 text-[14px] text-mist">You stay signed in on this phone. If it asks to save your password, tap Save.</p>
            </Card>
          ) : state === "joining" ? (
            <p className="mt-6 text-center text-mist">Adding you…</p>
          ) : state === "failed" ? (
            <>
              <p className="mt-4 font-semibold text-coral">{error}</p>
              <ContactUs className="mt-3" context={`my invite ${code} didn't work`} />
            </>
          ) : signedIn && !cameBack && !confirmed ? (
            <>
              <Button size="big" onClick={() => setConfirmed(true)}>
                Join as {ROLE_LABEL[info.role]} · {info.place}
              </Button>
              <p className="mt-2 text-center text-[13.5px] text-mist">You&rsquo;re already signed in. This adds the role to your account.</p>
            </>
          ) : signedIn === false && info.hasLogin && info.email ? (
            <form onSubmit={signInAndJoin} className="mt-4 space-y-3">
              <p className="font-semibold">You already have a MarketBVI login</p>
              <EmailLine email={info.email} />
              <PasswordField label="Your password" auto="current-password" value={form.password} show={showPw} onShow={() => setShowPw(!showPw)} onChange={(password) => setForm({ ...form, password })} />
              {error && <p className="font-semibold text-coral">{error}</p>}
              <Button size="big" type="submit">Sign in and join</Button>
              <p className="text-center text-[13.5px] text-mist">
                <button type="button" onClick={google} className="min-h-11 font-semibold text-palm underline">Signed up with Google? Continue with Google</button>
              </p>
            </form>
          ) : signedIn === false && own && info.email && info.name && !changeEmail ? (
            <form onSubmit={createLogin} className="mt-4 space-y-3">
              <p className="font-semibold">Everything&rsquo;s ready. Just choose a password.</p>
              <EmailLine email={form.email} onChange={() => setChangeEmail(true)} />
              <PasswordField label="Choose a password" auto="new-password" value={form.password} show={showPw} onShow={() => setShowPw(!showPw)} onChange={(password) => setForm({ ...form, password })} hint="At least 8 characters. You stay signed in on this phone, and it can save the password for you." />
              {error && <p className="font-semibold text-coral">{error}</p>}
              <Button size="big" type="submit">Join MarketBVI</Button>
              <p className="text-center text-[13.5px] text-mist">
                <button type="button" onClick={google} className="min-h-11 font-semibold text-palm underline">Or continue with Google</button>
              </p>
            </form>
          ) : signedIn === false && own ? (
            <form onSubmit={createLogin} className="mt-4 space-y-3">
              <p className="font-semibold">Create your login</p>
              {(
                [
                  ["name", "Your name", "text", "name"],
                  ["email", "Email", "email", "username"],
                ] as const
              ).map(([k, label, type, auto]) => (
                <label key={k} className="block">
                  <span className="text-[14px] font-semibold">{label}</span>
                  <input
                    type={type}
                    autoComplete={auto}
                    required
                    value={form[k]}
                    onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                    className="mt-1 h-12 w-full rounded-xl border border-ink/15 bg-white px-3 text-[16px]"
                  />
                </label>
              ))}
              <label className="block">
                <span className="text-[14px] font-semibold">Choose a password</span>
                <div className="mt-1 flex gap-2">
                  <input
                    type={showPw ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="h-12 min-w-0 flex-1 rounded-xl border border-ink/15 bg-white px-3 text-[16px]"
                  />
                  <button type="button" onClick={() => setShowPw(!showPw)} className="min-h-11 rounded-xl px-3 text-[14px] font-semibold text-palm">
                    {showPw ? "Hide" : "Show"}
                  </button>
                </div>
                <span className="mt-1 block text-[13px] text-mist">At least 8 characters. You&rsquo;ll sign in with this email and password.</span>
              </label>
              {error && <p className="font-semibold text-coral">{error}</p>}
              <Button size="big" type="submit">Create login and join</Button>
              <p className="text-center text-[13.5px] text-mist">
                <button type="button" onClick={() => setOwn(false)} className="min-h-11 font-semibold text-palm underline">Use Google instead</button>
              </p>
            </form>
          ) : signedIn === false ? (
            <>
              <Button size="big" onClick={google}>
                Continue with Google
              </Button>
              <p className="mt-2 text-center text-[13.5px] text-mist">{info.email ? `With ${info.email}.` : "Use the Google account you\u2019ll use at work."}</p>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setOwn(true);
                }}
                className="mt-2 min-h-11 w-full rounded-xl text-[15px] font-semibold text-palm underline"
              >
                {info.email ? "Or choose a password instead" : "No Google? Create a login with your email"}
              </button>
              <p className="mt-1 text-center text-[13px] text-mist">
                Already have a MarketBVI password?{" "}
                <Link href="/?email=1" onClick={() => localStorage.removeItem(PENDING_INVITE)} className="font-semibold text-palm underline">Sign in</Link>, then open this invite again.
              </p>
              {error && <p className="mt-2 font-semibold text-coral">{error}</p>}
            </>
          ) : null}
          <Card className="mt-6 text-[14px] text-mist">
            Tip: after you&rsquo;re in, put MarketBVI on your home screen (account menu → Put on home screen) so it opens like an app.
          </Card>
        </>
      )}
    </main>
  );
}

/** The email MarketBVI filled in, shown as the login they'll use (tap to fix a typo). */
function EmailLine({ email, onChange }: { email: string; onChange?: () => void }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-white px-3">
      <span className="min-w-0">
        <span className="block text-[13px] text-mist">Your login</span>
        <span className="block truncate font-semibold">{email}</span>
      </span>
      {onChange && (
        <button type="button" onClick={onChange} className="min-h-11 shrink-0 px-1 text-[14px] font-semibold text-palm">
          Change
        </button>
      )}
      {/* For the phone's password manager (iPhone Keychain, Google): the email saved with the password. Not "hidden":
          Safari skips hidden fields, so it's in the form but off screen. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
    </div>
  );
}

function PasswordField(p: { label: string; auto: string; value: string; show: boolean; onShow: () => void; onChange: (v: string) => void; hint?: string }) {
  return (
    <label className="block">
      <span className="text-[14px] font-semibold">{p.label}</span>
      <div className="mt-1 flex gap-2">
        <input
          type={p.show ? "text" : "password"}
          name="password"
          autoComplete={p.auto}
          autoFocus
          required
          minLength={8}
          value={p.value}
          onChange={(e) => p.onChange(e.target.value)}
          className="h-12 min-w-0 flex-1 rounded-xl border border-ink/15 bg-white px-3 text-[16px]"
        />
        <button type="button" onClick={p.onShow} className="min-h-11 rounded-xl px-3 text-[14px] font-semibold text-palm">
          {p.show ? "Hide" : "Show"}
        </button>
      </div>
      {p.hint && <span className="mt-1 block text-[13px] text-mist">{p.hint}</span>}
    </label>
  );
}
