// Stand-in for the card processor (not chosen yet — Stripe doesn't take BVI merchants).
// Real flow: the buyer enters the card on the processor's hosted page; we keep only a token
// and charge / refund that token later. No card number ever touches our servers.
import type { CardOnFile } from "@/domain/types";

export interface ProcessorResult {
  ok: boolean;
  ref?: string;
  reason?: string;
}

let n = 0;
export const mockProcessor = {
  /** amount > 0 charges, < 0 refunds. Demo: a token containing "decline" always fails. */
  charge(card: CardOnFile | null, amount: number): ProcessorResult {
    if (!card) return { ok: false, reason: "No card on file" };
    if (card.token.includes("decline")) return { ok: false, reason: "Card declined" };
    return { ok: true, ref: `${amount < 0 ? "rf" : "ch"}_${Date.now().toString(36)}${n++}` };
  },
};

export const demoCards: Record<string, CardOnFile> = {
  good: { brand: "Visa", last4: "4242", token: "tok_demo_visa" },
  declining: { brand: "Mastercard", last4: "0341", token: "tok_demo_decline" },
};
