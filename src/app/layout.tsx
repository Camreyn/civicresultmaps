import { precinctReviewEnabled } from "@/lib/nc-2026-precinct-access";
import type { Metadata } from "next";
import { homeTitle, homeDescription, siteOrigin, identityJsonLd, serializeJsonLd } from "@/lib/seo";
import { Analytics } from "@vercel/analytics/next";
import { ExplorerLinkAnalytics } from "./explorer-actions";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { equipmentCatalogMetadata } from "@/lib/equipment-catalog";
import { isEquipmentExplorerEnabled } from "@/lib/equipment-explorer-config";
import "./globals.css";

import "./workspace-layout-v2.css";
import "./workspace-layout-v3.css";
const siteUrl = siteOrigin;
const siteDescription = homeDescription;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: "Civic Result Maps",
  title: {
    default: homeTitle,
    template: "%s | Civic Result Maps",
  },
  description: siteDescription,
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon/favicon-16.png", sizes: "16x16", type: "image/png" },
    ],
    shortcut: "/favicon/favicon.ico",
    apple: [{ url: "/favicon/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: "website",
    title: "Civic Result Maps",
    description: siteDescription,
    url: siteUrl,
    siteName: "Civic Result Maps",
    images: [{ url: "/icons/logo/crm-logo-full-lockup.svg", alt: "Civic Result Maps" }],
  },
  twitter: {
    card: "summary",
    title: "Civic Result Maps",
    description: siteDescription,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const analytics = !precinctReviewEnabled();
  return (
    <html lang="en">
      <body data-public-analytics={analytics ? "" : undefined}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(identityJsonLd) }} />
        <SiteHeader equipmentEnabled={isEquipmentExplorerEnabled({
          catalogChannel: equipmentCatalogMetadata.channel,
          productionReady: equipmentCatalogMetadata.productionReady,
        })} />
        {children}
        <SiteFooter />
        {analytics && <><Analytics /><ExplorerLinkAnalytics /></>}
      </body>
    </html>
  );
}
