import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/components/InstallApp";
import { TourBar } from "@/components/demo/TourBar";
import { ActivityPing } from "@/components/ActivityPing";

export const metadata: Metadata = {
  title: "MarketBVI",
  description: "Order from every vendor in one cart.",
  applicationName: "MarketBVI",
  appleWebApp: { capable: true, title: "MarketBVI", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1E4D3A",
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700&family=Figtree:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="antialiased print:bg-white">
        <AppShell />
        <TourBar />
        <ActivityPing />
        {children}
      </body>
    </html>
  );
}
