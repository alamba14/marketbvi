// "Contact MarketBVI": WhatsApp, call or email the MarketBVI team, from anywhere something goes wrong.
import { contactSettings } from "@/domain/settings";

const wa = (msg: string) => `https://wa.me/${contactSettings.orderDeskPhone.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`;

export function ContactUs({ context = "", className = "" }: { context?: string; className?: string }) {
  const msg = `Hi MarketBVI${context ? ` — ${context}` : ""}: `;
  const btn = "inline-flex min-h-11 flex-1 items-center justify-center rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]";
  return (
    <div className={`rounded-card bg-white p-4 ${className}`}>
      <p className="font-semibold">Need help? Contact MarketBVI</p>
      <p className="text-[13.5px] text-mist">Something wrong with an order, a delivery, a payment or the app.</p>
      <div className="mt-2 flex gap-2">
        {contactSettings.orderDeskPhone && (
          <>
            <a className={btn} href={wa(msg)}>
              WhatsApp
            </a>
            <a className={btn} href={`tel:${contactSettings.orderDeskPhone}`}>
              Call
            </a>
          </>
        )}
        <a className={btn} href={`mailto:${contactSettings.email}?subject=${encodeURIComponent(`MarketBVI${context ? `: ${context}` : ""}`)}`}>
          Email
        </a>
      </div>
    </div>
  );
}
