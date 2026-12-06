"use client";
// The walkthrough's saved state (see src/components/demo/tour.ts, which builds the example screens).
import type { Cart, Role, Session } from "@/domain/types";
import { TOUR_KEY } from "@/lib/supabase";
import { useCart, useSession } from "./stores";

export interface TourState {
  role: Role;
  step: number;
  /** The person's own sign-in and carts, given back on exit. */
  real: Session | null;
  carts: Record<string, Cart>;
}

export function tourState(): TourState | null {
  try {
    const raw = localStorage.getItem(TOUR_KEY);
    return raw ? (JSON.parse(raw) as TourState) : null;
  } catch {
    return null;
  }
}

/** Leave the walkthrough: give back the person's own sign-in and carts, back to the live app. */
export function exitTour() {
  const s = tourState();
  if (s) {
    useCart.setState({ carts: s.carts ?? {} });
    if (s.real) useSession.getState().signIn(s.real);
    else useSession.getState().signOut();
  }
  localStorage.removeItem(TOUR_KEY);
  // Throw away the example data and its check-in copies.
  try {
    localStorage.removeItem("mbvi-tour-v1");
    for (const k of Object.keys(localStorage)) if (k.startsWith("mbvi:tour:")) localStorage.removeItem(k);
  } catch {
    /* storage blocked */
  }
  // Back to their own Home, reloaded so every screen reads the live data again.
  const home = s?.real ? { buyer: "/buyer", vendor: "/vendor", team: "/team", driver: "/driver" }[s.real.kind] : "/";
  window.location.assign(home);
}

