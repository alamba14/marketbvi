"use client";
// Set a new password from the emailed link (Supabase puts the recovery session in the URL).
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Screen, Title } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase";

export default function Reset() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Screen className="pt-10">
      <Title>Set a new password</Title>
      <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 10 characters" className="h-12 w-full rounded-xl border border-line bg-white px-3 text-[16px]" />
      {error && <p className="mt-1 text-sm font-semibold text-coral">{error}</p>}
      <Button
        full
        className="mt-3 h-14"
        disabled={password.length < 10}
        onClick={async () => {
          const { error } = await supabaseBrowser().auth.updateUser({ password });
          if (error) return setError("That link has expired. Ask for a new one from the sign-in page.");
          router.push("/");
        }}
      >
        Save and sign in
      </Button>
    </Screen>
  );
}
