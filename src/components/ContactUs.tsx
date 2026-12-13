"use client";
// "MarketBVI Support": one entry that opens to WhatsApp, call or email the MarketBVI team (founder 13/12).
// Opens on hover with a mouse, on tap on a phone. Used on the home screens and in the account menu.
import { useRef, useState, type PointerEvent } from "react";
import { contactSettings } from "@/domain/settings";
import { Icon, type IconName } from "./Icon";

/** The same three links everywhere; the message says who is writing. */
export function contactLinks(context = "") {
  const msg = `Hi MarketBVI${context ? `, ${context}` : ""}: `;
  return {
    whatsapp: contactSettings.orderDeskPhone ? `https://wa.me/${contactSettings.orderDeskPhone.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}` : null,
    call: contactSettings.orderDeskPhone ? `tel:${contactSettings.orderDeskPhone}` : null,
    email: `mailto:${contactSettings.email}?subject=${encodeURIComponent(`MarketBVI${context ? `: ${context}` : ""}`)}`,
  };
}

function contactMethods(context: string): { label: string; href: string; icon: IconName }[] {
  const l = contactLinks(context);
  return [
    ...(l.whatsapp ? [{ label: "WhatsApp", href: l.whatsapp, icon: "chat" as const }] : []),
    ...(l.call ? [{ label: "Call", href: l.call, icon: "phone" as const }] : []),
    { label: "Email", href: l.email, icon: "mail" as const },
  ];
}

/** Open/close on tap; with a mouse, also on hover. */
function useSupportToggle() {
  const [open, setOpen] = useState(false);
  const pointer = useRef("");
  const mouse = (o: boolean) => (e: PointerEvent) => {
    pointer.current = e.pointerType;
    if (e.pointerType === "mouse") setOpen(o);
  };
  // With a mouse the hover already opened it, so a click keeps it open (moving away closes it); a tap toggles.
  const toggle = () => setOpen((o) => (pointer.current === "mouse" ? true : !o));
  return { open, toggle, onPointerEnter: mouse(true), onPointerLeave: mouse(false) };
}

/** Home-screen card: "MarketBVI Support" → WhatsApp · Call · Email. */
export function ContactUs({ context = "", className = "" }: { context?: string; className?: string }) {
  const { open, toggle, onPointerEnter, onPointerLeave } = useSupportToggle();
  const methods = contactMethods(context);
  return (
    <div className={`rounded-card bg-white ${className}`} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <button onClick={toggle} aria-expanded={open} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-palm-soft text-palm">
          <Icon name="help" size={22} />
        </span>
        <span className="flex-1 font-semibold">MarketBVI Support</span>
        <Icon name="down" size={18} className={`text-mist transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="flex gap-2 px-4 pb-4">
          {methods.map((m) => (
            <a key={m.label} href={m.href} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-[14.5px] font-semibold text-palm shadow-[inset_0_0_0_1.5px_var(--color-palm)]">
              <Icon name={m.icon} size={17} /> {m.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

/** Account-menu entry: one "MarketBVI Support" row that opens to the three ways to reach the team. */
export function SupportMenuItem({ context = "", itemClass }: { context?: string; itemClass: string }) {
  const { open, toggle, onPointerEnter, onPointerLeave } = useSupportToggle();
  return (
    <div onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <button onClick={toggle} aria-expanded={open} className={`${itemClass} text-left`}>
        <Icon name="help" size={18} /> <span className="flex-1">MarketBVI Support</span>
        <Icon name="down" size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mb-1 ml-4 border-l-2 border-line pl-2">
          {contactMethods(context).map((m) => (
            <a key={m.label} href={m.href} className={itemClass}>
              <Icon name={m.icon} size={17} /> {m.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
