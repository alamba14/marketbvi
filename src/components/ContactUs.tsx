// "Contact MarketBVI": WhatsApp, call or email the MarketBVI team, from anywhere something goes wrong.
import { contactSettings } from "@/domain/settings";

/** The same three links everywhere (Contact box, account menu); the message says who is writing. */
export function contactLinks(context = "") {
  const msg = `Hi MarketBVI${context ? `, ${context}` : ""}: `;
  return {
    whatsapp: contactSettings.orderDeskPhone ? `https://wa.me/${contactSettings.orderDeskPhone.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}` : null,
    call: contactSettings.orderDeskPhone ? `tel:${contactSettings.orderDeskPhone}` : null,
    email: `mailto:${contactSettings.email}?subject=${encodeURIComponent(`MarketBVI${context ? `: ${context}` : ""}`)}`,
  };
}

export function ContactUs({ context = "", className = "" }: { context?: string; className?: string }) {
  const links = contactLinks(context);
  const btn = "inline-flex min-h-11 flex-1 items-center justify-center rounded-xl px-3 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]";
  return (
    <div className={`rounded-card bg-white p-4 ${className}`}>
      <p className="font-semibold">Need help? Contact MarketBVI</p>
      <p className="text-[13.5px] text-mist">Something wrong with an order, a delivery, a payment or the app.</p>
      <div className="mt-2 flex gap-2">
        {links.whatsapp && (
          <a className={btn} href={links.whatsapp}>
            WhatsApp
          </a>
        )}
        {links.call && (
          <a className={btn} href={links.call}>
            Call
          </a>
        )}
        <a className={btn} href={links.email}>
          Email
        </a>
      </div>
    </div>
  );
}
