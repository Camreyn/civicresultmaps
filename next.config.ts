import type { NextConfig } from "next";

import { resolveEquipmentCatalogChannel } from "./src/lib/equipment-catalog-channel";

const equipmentCatalogChannel = resolveEquipmentCatalogChannel();

const nextConfig: NextConfig = {
  ...(process.platform === "win32"
    ? {
        // Next's logical-core fan-out can terminate page-data child processes on Windows.
        // This retains full static generation while keeping worker creation predictable.
        experimental: { cpus: 4 },
      }
    : {}),
  images: {
    remotePatterns: [
      {
        hostname: "**.public.blob.vercel-storage.com",
        protocol: "https",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
      },
      {
        source: "/embed/map",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self' https:" }],
      },
      {
        source: "/elections/2026/north-carolina/precincts",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/vendor/webr/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
  typedRoutes: true,
  outputFileTracingIncludes: {
    "/embed/map": ["./public/data/national-counties.geojson", "./data/canonical-jurisdictions.json"],
    "/api/**/*": ["./data/canonical-jurisdictions.json"],
    "/api/admin/setup-database": ["./drizzle/**/*"],
    "/api/social-card": ["./public/data/national-counties.geojson", "./data/map-thumbnail-paths/*.json.gz", "./data/ak-2024-legacy-house-district-overlay.json"],
    "/api/county-social-card": ["./public/data/national-counties.geojson", "./data/map-thumbnail-paths/*.json.gz"],
  },
  outputFileTracingExcludes: {
    "/elections/2026/north-carolina/precincts": ["./.etl/**/*"],
  },
  turbopack: {
    root: __dirname,
    resolveAlias: {
      "@equipment-catalog-data": `./data/equipment-catalog.${equipmentCatalogChannel}.json`,
    },
  },
};

export default nextConfig;
