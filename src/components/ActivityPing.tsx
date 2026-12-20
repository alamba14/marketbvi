"use client";
// Writes down which screen is open (see src/lib/activity.ts). Renders nothing.
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { pingScreen } from "@/lib/activity";

export function ActivityPing() {
  const path = usePathname();
  useEffect(() => {
    // Signed-out screens (sign-in, invite, reset) are refused by the server anyway; skip the call.
    if (path && path !== "/" && !path.startsWith("/join") && path !== "/reset" && path !== "/privacy") pingScreen(path);
  }, [path]);
  return null;
}
