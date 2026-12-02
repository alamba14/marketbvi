"use client";
import { useState } from "react";
import { formatTimestamp } from "@/domain/dates";
import type { OrderEvent } from "@/domain/types";
import { Chevron } from "./ui";

/** Collapsible "Messages" row with the order's full log. */
export function OrderMessages({ events, startOpen }: { events: OrderEvent[]; startOpen?: boolean }) {
  const [open, setOpen] = useState(!!startOpen);
  return (
    <>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="mt-2 flex min-h-14 w-full items-center gap-2.5 border-b border-line px-0.5 py-4 text-left font-semibold">
        <span className="flex-1">Messages and history</span>
        <b className="font-semibold text-mist">{events.length}</b>
        <Chevron down={open} />
      </button>
      {open && (
        <ul className="py-1">
          {[...events].reverse().map((e, i) => (
            <li key={i} className="my-2 text-[14.5px]">
              <b className="block text-[13px]">
                {e.who}
                {e.onBehalfOf && ` for ${e.onBehalfOf}`}
                <span className="font-normal text-mist"> · {formatTimestamp(e.at)}</span>
              </b>
              {e.text}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
