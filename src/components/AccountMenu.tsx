"use client";
import { useRouter } from "next/navigation";
import { dataSource, supabaseBrowser } from "@/lib/supabase";
import { useSession } from "@/state/stores";

export function AccountMenu() {
  const { session, signOut } = useSession();
  const router = useRouter();
  if (!session) return null;
  const initials = session.userName.split(/[ ,]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("");
  return (
    <button
      onClick={async () => {
        signOut();
        if (dataSource === "supabase") await supabaseBrowser().auth.signOut();
        router.push("/");
      }}
      title={`${session.userName} — switch account`}
      className="grid h-10 w-10 place-items-center rounded-full bg-palm text-sm font-bold text-white"
    >
      {initials}
    </button>
  );
}
