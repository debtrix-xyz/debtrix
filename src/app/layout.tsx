import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { JsonLd } from "@/components/site/JsonLd";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Motion } from "@/components/site/Motion";
import { SmoothScroll } from "@/components/site/SmoothScroll";
import { MOTION_BOOT } from "@/lib/motionBoot";
import { WalletModalProvider } from "@/components/wallet/WalletButton";
import { WalletProvider } from "@/components/wallet/WalletProvider";
import { BRAND, DOMAIN_LIVE } from "@/config/brand";
import { HOME_DESCRIPTION, HOME_TITLE, siteLd } from "@/lib/seo";

// Self-hosted variable faces, SIL Open Font License (src/fonts/OFL-geist.txt, src/fonts/OFL-sora.txt).
const sans = localFont({ src: [{ path: "../fonts/geist-var.woff2", weight: "100 900", style: "normal" }], variable: "--font-geist", display: "swap" });
const mono = localFont({ src: [{ path: "../fonts/geist-mono-var.woff2", weight: "100 900", style: "normal" }], variable: "--font-geist-mono", display: "swap" });
const display = localFont({ src: [{ path: "../fonts/sora-latin-var.woff2", weight: "100 800", style: "normal" }], variable: "--font-sora", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(BRAND.url),
  title: { default: HOME_TITLE, template: `%s | ${BRAND.name}` },
  description: HOME_DESCRIPTION,
  applicationName: BRAND.name,
  icons: { icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/icon.png", type: "image/png", sizes: "512x512" }], apple: "/apple-icon.png" },
  ...(DOMAIN_LIVE ? {} : { robots: { index: false, follow: true } }),
};

export const viewport: Viewport = { themeColor: "#000000", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        {/* Reveal gate before first paint (skipped under reduced motion or in a hidden tab); see components/site/Motion.tsx */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      </head>
      <body>
        <a className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-[5px] focus:bg-[#ccff00] focus:px-4 focus:py-2 focus:text-black" href="#main">
          Skip to content
        </a>
        <JsonLd data={siteLd} />
        <WalletProvider>
          <WalletModalProvider>
            <SiteHeader />
            <main id="main">{children}</main>
            <SiteFooter />
            <Motion />
            <SmoothScroll />
          </WalletModalProvider>
        </WalletProvider>
      </body>
    </html>
  );
}
