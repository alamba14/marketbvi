"use client";
// Client-only state: who is signed in (demo) and each property's cart.
// Real auth replaces useSession with Supabase Auth later.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Cart, Session } from "@/domain/types";
import { dataSource } from "@/lib/supabase";

interface SessionState {
  session: Session | null;
  signIn: (s: Session) => void;
  signOut: () => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      session: null,
      signIn: (session) => set({ session }),
      signOut: () => set({ session: null }),
    }),
    {
      name: "mbvi-session",
      // Live app: a session saved before roles were kept goes back to the role list once.
      version: 1,
      migrate: (old) => {
        const s = old as { session?: Session | null } | undefined;
        if (dataSource === "supabase" && s?.session && !s.session.roles) return { session: null } as SessionState;
        return old as SessionState;
      },
    },
  ),
);

interface CartState {
  carts: Record<string, Cart>;
  get: (propertyId: string) => Cart;
  setQty: (propertyId: string, productId: string, qty: number) => void;
  setDay: (propertyId: string, iso: string) => void;
  setNote: (propertyId: string, vendorId: string, note: string) => void;
  clear: (propertyId: string) => void;
}

const emptyCart = (propertyId: string): Cart => ({ propertyId, deliveryDate: null, lines: [], notes: {} });

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      carts: {},
      get: (propertyId) => get().carts[propertyId] ?? emptyCart(propertyId),
      setQty: (propertyId, productId, qty) =>
        set((s) => {
          const cart = s.carts[propertyId] ?? emptyCart(propertyId);
          const others = cart.lines.filter((l) => l.productId !== productId);
          const lines = qty > 0 ? [...others, { productId, qty }] : others;
          // keep original order for existing lines
          const ordered = cart.lines.some((l) => l.productId === productId)
            ? cart.lines.map((l) => (l.productId === productId ? { productId, qty } : l)).filter((l) => l.qty > 0)
            : lines;
          return { carts: { ...s.carts, [propertyId]: { ...cart, lines: ordered } } };
        }),
      setDay: (propertyId, iso) =>
        set((s) => ({ carts: { ...s.carts, [propertyId]: { ...(s.carts[propertyId] ?? emptyCart(propertyId)), deliveryDate: iso } } })),
      setNote: (propertyId, vendorId, note) =>
        set((s) => {
          const cart = s.carts[propertyId] ?? emptyCart(propertyId);
          return { carts: { ...s.carts, [propertyId]: { ...cart, notes: { ...cart.notes, [vendorId]: note } } } };
        }),
      clear: (propertyId) => set((s) => ({ carts: { ...s.carts, [propertyId]: emptyCart(propertyId) } })),
    }),
    { name: "mbvi-carts" },
  ),
);

/** zustand persist hydrates after first render; use this to avoid hydration mismatches. */
export function useHydrated() {
  const [h, setH] = useState(false);
  useEffect(() => setH(true), []);
  return h;
}
