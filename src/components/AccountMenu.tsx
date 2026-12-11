"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { dataSource, inTour, supabaseBrowser } from "@/lib/supabase";
import { exitTour } from "@/state/tour";
import { useSession } from "@/state/stores";
import { Icon } from "./Icon";
import { InstallAppItem } from "./InstallApp";
import { can } from "@/domain/roles";
import { rolesOf } from "@/state/useCan";
import { contactLinks } from "./ContactUs";

/** Account chip in the top bar: who you are, tap for sign out. */
export function AccountMenu({ label }: { label?: string }) {
  const { session, signOut } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!session) return null;
  const admin = session.kind === "team" && can(rolesOf(session), "admin");
  const walkthrough = inTour(); // example screens: only "Leave", never a real sign-out
  const contact = contactLinks(`${session.userName}${label ? ` (${label})` : ""} here`);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-11 min-w-0 items-center gap-1.5 rounded-full bg-white py-2 pr-3 pl-3.5 text-[14px] font-semibold whitespace-nowrap shadow-[0_1px_0_var(--color-line)]"
      >
        <span className="max-w-[36vw] truncate sm:max-w-[180px]">{label ?? session.userName}</span>
        <Icon name="down" size={16} />
      </button>
      {open && (
        <>
          <button className="fixed inset-0 z-30 cursor-default" aria-label="Close" onClick={() => setOpen(false)} />
          <div className="absolute top-12 right-0 z-40 w-60 rounded-2xl bg-white p-2 shadow-[0_12px_34px_rgba(18,52,59,0.22)]">
            {walkthrough ? (
              <button onClick={exitTour} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left font-semibold text-palm hover:bg-sea">
                <Icon name="x" size={18} /> Leave the example
              </button>
            ) : (
            <>
            <p className="px-3 pt-2 pb-1 text-[13.5px] text-mist">Signed in as</p>
            <p className="px-3 pb-2 font-semibold">{session.userName}</p>
            {admin && (
              <Link href="/team/people" onClick={() => setOpen(false)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea">
                <Icon name="user" size={18} /> People and access
              </Link>
            )}
            {admin && (
              <Link href="/team/catalog" onClick={() => setOpen(false)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea">
                <Icon name="shop" size={18} /> Catalog import
              </Link>
            )}
            {admin && (
              <Link href="/team/photos" onClick={() => setOpen(false)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea">
                <Icon name="shop" size={18} /> Product photos
              </Link>
            )}
            {admin && (
              <Link href="/team/alerts" onClick={() => setOpen(false)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea">
                <Icon name="phone" size={18} /> Texts sent
              </Link>
            )}
            {admin && (
              <Link href="/team/setup" onClick={() => setOpen(false)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea">
                <Icon name="list" size={18} /> Kitchens and vendors
              </Link>
            )}
            {admin && (
              <Link href="/team/invites" onClick={() => setOpen(false)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea">
                <Icon name="plus" size={18} /> Invite with QR code
              </Link>
            )}
            {dataSource === "supabase" && (
              <button
                onClick={() => {
                  // Keep the sign-in; go back to the role list (several roles = several choices).
                  signOut();
                  router.push("/");
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left font-semibold text-palm hover:bg-sea"
              >
                <Icon name="list" size={18} /> Switch role
              </button>
            )}
            {session.kind !== "team" && (
              <>
                {contact.call && (
                  <a href={contact.call} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea">
                    <Icon name="phone" size={18} /> Call MarketBVI
                  </a>
                )}
                {contact.whatsapp && (
                  <a href={contact.whatsapp} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea">
                    <Icon name="phone" size={18} /> WhatsApp MarketBVI
                  </a>
                )}
                <a href={contact.email} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea">
                  <Icon name="phone" size={18} /> Email MarketBVI
                </a>
              </>
            )}
            <Link href="/tour" onClick={() => setOpen(false)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea">
              <Icon name="map" size={18} /> How an order moves
            </Link>
            <InstallAppItem className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left font-semibold text-palm hover:bg-sea" />
            <button
              onClick={async () => {
                signOut();
                if (dataSource === "supabase") await supabaseBrowser().auth.signOut();
                router.push("/");
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 font-semibold text-palm hover:bg-sea"
            >
              <Icon name="user" size={18} /> {dataSource === "mock" ? "Switch account" : "Sign out"}
            </button>
            </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
