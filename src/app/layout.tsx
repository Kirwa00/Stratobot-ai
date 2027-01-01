import type { Metadata, Viewport } from "next";
import { DM_Serif_Display, Geist, IBM_Plex_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { StrategyProvider } from "@/lib/store";
import { ChatWidget } from "@/components/ChatWidget";
import { PageShell } from "@/components/PageShell";
import "./globals.css";

// Font optimization for mobile performance - subset and display swap
// Headings: a high-contrast display serif (one weight, see .font-display in globals.css).
const dmSerif = DM_Serif_Display({
  variable: "--font-dm-serif",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  preload: true,
});

const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  preload: true,
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  preload: false, // Load on demand for data display
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.stratobot.trade"),
  title: "StratoBot AI",
  description: "Turn your trading strategy into an Expert Advisor without hiring a programmer.",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "StratoBot" },
  // Mobile optimization
  formatDetection: {
    telephone: false,
  },
  // Preconnect to external resources
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-status-bar-style": "default",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f3ee" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1b18" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  // Mobile optimization
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${dmSerif.variable} ${geist.variable} ${plexMono.variable} h-full antialiased`}
    >
      <head>
        {/* Preconnect to font domains for performance */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        
        {/* Material Symbols - optimized loading */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap"
          rel="stylesheet"
        />
        <style>{`
          .material-symbols-outlined {
            font-family: 'Material Symbols Outlined';
            font-weight: normal;
            font-style: normal;
            font-size: 22px;
            line-height: 1;
            letter-spacing: normal;
            text-transform: none;
            display: inline-block;
            white-space: nowrap;
            word-wrap: normal;
            direction: ltr;
            -webkit-font-feature-settings: 'liga';
            -webkit-font-smoothing: antialiased;
            font-variation-settings: 'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24;
          }
        `}</style>
      </head>
      <body className="min-h-full flex flex-col font-body">
        <StrategyProvider>
          <PageShell>{children}</PageShell>
          <ChatWidget />
        </StrategyProvider>
        <Analytics />
      </body>
    </html>
  );
}
