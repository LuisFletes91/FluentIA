import type { Metadata, Viewport } from "next";
import { MockBanner } from "@/components/mock-banner";
import { isMockMode } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: "FluentAI",
  description: "Personal English coach from B2 towards conversational C1.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b1a33",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:p-2">
          Skip to content
        </a>
        {isMockMode() && <MockBanner />}
        {children}
      </body>
    </html>
  );
}
