"use client";
// "Put MarketBVI on your home screen": registers the service worker, and gives each phone
// the right way to install (Android/Chrome: the install prompt; iPhone: Share → Add to Home Screen).
import { useEffect, useState } from "react";
import { create } from "zustand";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const useInstall = create<{ prompt: PromptEvent | null; installed: boolean }>(() => ({ prompt: null, installed: false }));

const standalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
const isIos = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);

/** Mounted once in the root layout. */
export function AppShell() {
  useEffect(() => {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("/sw.js").catch(() => {});
    useInstall.setState({ installed: standalone() });
    const onPrompt = (e: Event) => {
      e.preventDefault();
      useInstall.setState({ prompt: e as PromptEvent });
    };
    const onInstalled = () => useInstall.setState({ prompt: null, installed: true });
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

/** Menu row + short how-to. Hidden once the app is open from the home screen. */
export function InstallAppItem({ className }: { className: string }) {
  const { prompt, installed } = useInstall();
  const [help, setHelp] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => setIos(isIos()), []);
  if (installed) return null;
  return (
    <>
      <button
        className={className}
        onClick={async () => {
          if (prompt) {
            await prompt.prompt();
            await prompt.userChoice;
            useInstall.setState({ prompt: null });
          } else setHelp((h) => !h);
        }}
      >
        <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x={6} y={2} width={12} height={20} rx={2.5} />
          <path d="M12 7v7m-3-3 3 3 3-3" />
        </svg>
        Put on home screen
      </button>
      {help && (
        <p className="px-3 pb-2 text-[13.5px] leading-snug text-mist">
          {ios
            ? "In Safari, tap the Share button (square with an arrow), then “Add to Home Screen”, then Add."
            : "Open your browser’s menu (⋮), then “Install app” or “Add to Home screen”."}
        </p>
      )}
    </>
  );
}
