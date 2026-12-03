// Privacy notice (plain draft for the founder's lawyer to review). Linked from Google's sign-in setup.
import Link from "next/link";
import { Logo } from "@/components/TopBar";

export const metadata = { title: "Privacy · MarketBVI" };

export default function Privacy() {
  return (
    <main className="mx-auto w-full max-w-md px-5 pt-6 pb-16 text-[15.5px] leading-relaxed">
      <Link href="/">
        <Logo />
      </Link>
      <h1 className="mt-6 text-[30px] leading-tight font-bold">Privacy</h1>
      <p className="mt-1 text-[13.5px] text-mist">Draft, December 2026. To be reviewed by our lawyer.</p>

      <h2 className="mt-6 text-[19px] font-bold">Who we are</h2>
      <p className="mt-1">MarketBVI helps hotels and restaurants in the British Virgin Islands order from local vendors and get deliveries by ferry, barge and our driver. Contact: alamba14@gmail.com.</p>

      <h2 className="mt-6 text-[19px] font-bold">What we keep</h2>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        <li>Your name and email from Google or from the sign-in you use, and the role your business gives you.</li>
        <li>Orders, changes, box counts, delivery names and photos, check-ins and credits, so every order has one record.</li>
        <li>Pay-day approvals and the last four digits of the card on file. Card numbers are held by the card processor, never by us.</li>
      </ul>

      <h2 className="mt-6 text-[19px] font-bold">Who sees it</h2>
      <p className="mt-1">Your business sees its own orders. Each vendor sees only the orders sent to it. Drivers see delivery details without prices. The MarketBVI team sees what it needs to run deliveries and pay days. We don&rsquo;t sell your information or use it for advertising.</p>

      <h2 className="mt-6 text-[19px] font-bold">Where it&rsquo;s kept</h2>
      <p className="mt-1">On Supabase (database and sign-in) and Vercel (the app), both in the United States, with access limited by role.</p>

      <h2 className="mt-6 text-[19px] font-bold">Your choices</h2>
      <p className="mt-1">Ask us to correct or delete your account at any time. Order and payment records are kept as long as accounting rules require.</p>
    </main>
  );
}
