import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Analytics } from "@/components/Analytics";
import { ConsentBanner } from "@/components/ConsentBanner";

const siteTitle =
  "GIKSN Research · Rebuilding the AI stack in Rust, in public";
const siteDescription =
  "An independent lab rebuilding the AI stack in Rust, from GPU kernels and inference engines to agent frameworks. Open source, written up in public. Go follows Rust.";

export const metadata: Metadata = {
  metadataBase: new URL("https://giksn.com"),
  title: siteTitle,
  description: siteDescription,
  // Icons use the App Router file convention. Both share cards use the
  // supplied 1200 by 630 image; legacy share-image URLs remain available.
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://giksn.com",
    siteName: "GIKSN Research",
    title: siteTitle,
    description: siteDescription,
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "GIKSN Research" }],
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
    images: ["/og-image.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <head>
        {[
          "/fonts/space-grotesk/latin-wght.woff2",
          "/fonts/ubuntu/latin-400.woff2",
          "/fonts/ubuntu/latin-500.woff2",
        ].map((href) => (
          <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="anonymous" />
        ))}
        {/* Preload the display face used for the top wordmark so it is not
            waiting on a paint after fonts.css resolves. */}
        <link
          rel="preload"
          href="/fonts/Blanka-Regular.woff"
          as="font"
          type="font/woff"
          crossOrigin="anonymous"
        />
        {/* If analytics ever loads, warm the connection early. Consent-gated
            so the actual script is still deferred, but the TCP handshake
            plus TLS to Google's tag manager can start in parallel. */}
        <link
          rel="dns-prefetch"
          href="https://www.googletagmanager.com"
        />
      </head>
      <body className="min-h-full flex flex-col bg-paper text-ink">
        {children}
        <ConsentBanner />
        <Analytics />
      </body>
    </html>
  );
}
