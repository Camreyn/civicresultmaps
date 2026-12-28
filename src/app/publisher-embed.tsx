"use client";

import { useState } from "react";
import { absoluteUrl } from "@/lib/seo";
import type { SupportedPresidentialYear } from "@/lib/api-version";
import styles from "./county-vote-map.module.css";

export function PublisherEmbed({ state, year, fips }: {
  state: string; year: SupportedPresidentialYear; fips?: string;
}) {
  const [status, setStatus] = useState("");
  const params = new URLSearchParams({ state, year: String(year), mode: "votes-3d" });
  if (fips) params.set("fips", fips);
  const url = absoluteUrl("/embed/map?" + params).replaceAll("&", "&amp;");
  const snippet = `<iframe title="${year} presidential votes by county — Civic Result Maps" src="${url}" width="100%" height="680" loading="lazy" referrerpolicy="no-referrer" style="border:0"></iframe>`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(snippet);
      setStatus("Embed code copied.");
    } catch {
      setStatus("Select and copy the code below.");
    }
  }

  return (
    <details className={styles.embed}>
      <summary>Embed this map</summary>
      <p>Publish an interactive county map with attribution and a link to the full results. The race, state and year stay fixed.</p>
      <button type="button" data-action-link="embed-copy" onClick={copy}>Copy embed code</button>
      <span role="status"> {status}</span>
      <textarea aria-label="Map embed code" rows={4} readOnly value={snippet} onFocus={e => e.currentTarget.select()} />
    </details>
  );
}
