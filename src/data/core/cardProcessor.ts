import type { CardOnFile } from "@/domain/types";

export interface ProcessorResult {
  ok: boolean;
  ref?: string;
  reason?: string;
}

/**
 * The card processor behind MarketBVI's own charges. Not chosen yet (founder, 29/11):
 * either a payment link per charge, or a US-bank-account processor. Whichever it is,
 * it plugs in here: charge (amount > 0) or refund (amount < 0) a stored token.
 */
export interface CardProcessor {
  charge(card: CardOnFile | null, amount: number): ProcessorResult;
}
