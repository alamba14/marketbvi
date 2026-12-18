"use client";
// Two-step code (Supabase MFA, authenticator app) in front of anything that moves money or
// gives access. The server checks it too (src/server/permissions.ts → twoStep); this screen
// is how a person sets it up once and types a code once per sign-in.
// Demo mode: no codes, the children show straight away.
import { useCallback, useEffect, useState } from "react";
import { Button, Card, Screen } from "@/components/ui";
import { activeSource, supabaseBrowser } from "@/lib/supabase";
import { securitySettings } from "@/domain/settings";

type State =
  | { kind: "checking" }
  | { kind: "ok" }
  | { kind: "verify"; factorId: string }
  | { kind: "intro" }
  | { kind: "setup"; factorId: string; qr: string; secret: string; uri: string };

const mfa = async () => (await supabaseBrowser()).auth.mfa;

async function current(): Promise<State> {
  const { data: level } = await (await mfa()).getAuthenticatorAssuranceLevel();
  if (level?.currentLevel === "aal2") return { kind: "ok" };
  const { data } = await (await mfa()).listFactors();
  const verified = data?.totp.find((f) => f.status === "verified");
  return verified ? { kind: "verify", factorId: verified.id } : { kind: "intro" };
}

/** Shows `children` only once this session has a two-step code. */
export function TwoStepGate({ children, what, screen }: { children: React.ReactNode; what: string; screen?: boolean }) {
  // Switched off (securitySettings, founder 4/12): no code asked anywhere. A constant, so hooks stay in order.
  if (!securitySettings.twoStepRequired) return <>{children}</>;
  return <Gate what={what} screen={screen}>{children}</Gate>;
}

function Gate({ children, what, screen }: { children: React.ReactNode; what: string; screen?: boolean }) {
  const view = useTwoStepView(what);
  if (view === null) return <>{children}</>;
  return screen ? <Screen>{view}</Screen> : view;
}

function useTwoStepView(what: string): React.ReactNode | null {
  const [state, setState] = useState<State>(activeSource() === "mock" ? { kind: "ok" } : { kind: "checking" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(() => {
    current()
      .then(setState)
      .catch(() => setError("Couldn't check your two-step code. Check the signal and reload."));
  }, []);
  useEffect(() => {
    if (activeSource() !== "mock") refresh();
  }, [refresh]);

  if (state.kind === "ok") return null;
  if (state.kind === "checking") return <p className="py-4 text-center text-[14px] text-mist">Checking your two-step code…</p>;

  async function startSetup() {
    setBusy(true);
    setError(null);
    try {
      // A setup that was started and never finished blocks a new one: clear it first.
      const { data } = await (await mfa()).listFactors();
      for (const f of data?.all ?? []) if (f.factor_type === "totp" && f.status === "unverified") await (await mfa()).unenroll({ factorId: f.id });
      const { data: e, error } = await (await mfa()).enroll({ factorType: "totp", friendlyName: `MarketBVI ${new Date().toISOString().slice(0, 10)}`, issuer: "MarketBVI" });
      if (error || !e) throw error ?? new Error("no factor");
      setState({ kind: "setup", factorId: e.id, qr: e.totp.qr_code, secret: e.totp.secret, uri: e.totp.uri });
    } catch {
      setError("Couldn't start the setup. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  }

  async function check(factorId: string) {
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) return setError("Type the 6 numbers your authenticator app shows.");
    setBusy(true);
    setError(null);
    const { error } = await (await mfa()).challengeAndVerify({ factorId, code: digits });
    setBusy(false);
    if (error) return setError("That code didn't work. Codes change every 30 seconds — type the one showing now.");
    setCode("");
    setState({ kind: "ok" });
  }

  const codeInput = (
    <input
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={7}
      value={code}
      onChange={(e) => setCode(e.target.value)}
      placeholder="123 456"
      aria-label="Two-step code"
      className="mt-3 min-h-14 w-full rounded-2xl bg-sea px-4 text-center font-display text-[26px] tracking-[0.3em] tabular outline-none focus:ring-2 focus:ring-palm"
    />
  );
  const err = error && <p className="mt-2 text-center text-[14px] font-semibold text-coral">{error}</p>;

  if (state.kind === "verify")
    return (
      <Card className="mt-3">
        <h3 className="font-display text-[20px] font-bold">Two-step code</h3>
        <p className="mt-1 text-[14.5px] text-mist">To {what}, type the 6-digit code from your authenticator app. Once per sign-in.</p>
        {codeInput}
        {err}
        <Button size="big" disabled={busy} onClick={() => check(state.factorId)}>
          {busy ? "Checking…" : "Continue"}
        </Button>
        <p className="mt-2 text-center text-[13px] text-mist">New phone or lost it? Ask the MarketBVI team to reset your two-step code.</p>
      </Card>
    );

  if (state.kind === "intro")
    return (
      <Card className="mt-3">
        <h3 className="font-display text-[20px] font-bold">Turn on two-step codes</h3>
        <p className="mt-1 text-[14.5px] text-mist">
          To {what}, MarketBVI asks for a code from your phone as well as your sign-in, so nobody else can move money in your name. It takes about two minutes, once.
        </p>
        <p className="mt-3 text-[14.5px]">
          First install a free authenticator app: <b>Google Authenticator</b> or <b>Microsoft Authenticator</b> (App Store or Play Store).
        </p>
        {err}
        <Button size="big" disabled={busy} onClick={startSetup}>
          {busy ? "Starting…" : "I have the app — set it up"}
        </Button>
      </Card>
    );

  // setup
  return (
    <Card className="mt-3">
      <h3 className="font-display text-[20px] font-bold">Add MarketBVI to your app</h3>
      <ol className="mt-2 space-y-3 text-[14.5px]">
        <li>
          <b>1.</b> On this phone: tap{" "}
          <a href={state.uri} className="font-semibold text-palm underline">
            Open in authenticator app
          </a>
          . On a computer: scan this with the app.
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={state.qr} alt="Setup code to scan" className="mx-auto mt-2 h-40 w-40 rounded-lg bg-white p-1" />
        </li>
        <li>
          <b>2.</b> Or type this key in the app (&ldquo;Enter a setup key&rdquo;):
          <span className="mt-1 flex items-center gap-2">
            <code className="flex-1 rounded-lg bg-sea px-2 py-1.5 text-[13px] break-all">{state.secret}</code>
            <button
              type="button"
              className="min-h-11 rounded-xl px-3 text-[14px] font-semibold text-palm"
              onClick={async () => {
                await navigator.clipboard?.writeText(state.secret).catch(() => {});
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </span>
        </li>
        <li>
          <b>3.</b> Type the 6-digit code the app now shows for MarketBVI:
        </li>
      </ol>
      {codeInput}
      {err}
      <Button size="big" disabled={busy} onClick={() => check(state.factorId)}>
        {busy ? "Checking…" : "Turn on two-step codes"}
      </Button>
    </Card>
  );
}
