"use client";

import { Check, Download, Link2, Share2 } from "lucide-react";
import { useState } from "react";
import { countyCardImage } from "@/lib/county-card";
import { absoluteUrl } from "@/lib/seo";
import styles from "./county-card-share.module.css";

type CountyCardShareProps = {
  fips: string;
  path: string;
};

export function CountyCardShare({ fips, path }: CountyCardShareProps) {
  const [status, setStatus] = useState("");
  const downloadPath = countyCardImage(fips, "").path;

  async function copyLink() {
    const url = absoluteUrl(path);
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Card link copied.");
    } catch {
      setStatus("Copy unavailable. Use the download link or copy the address manually.");
    }
  }

  async function shareLink() {
    const url = absoluteUrl(path);
    if (!navigator.share) {
      await copyLink();
      return;
    }
    try {
      await navigator.share({ title: "County result card", url });
      setStatus("Card link shared.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus("Sharing unavailable. Use Copy card link instead.");
    }
  }

  return (
    <div className={styles.share}>
      <div className={styles.actions}>
        <button data-action-link="county-share" onClick={shareLink} type="button">
          <Share2 aria-hidden size={15} /> Share card
        </button>
        <button data-action-link="county-share" onClick={copyLink} type="button">
          {status === "Card link copied." ? <Check aria-hidden size={15} /> : <Link2 aria-hidden size={15} />}
          {status === "Card link copied." ? "Link copied" : "Copy card link"}
        </button>
        <a
          className={styles.download}
          download={`county-${fips}-2024.png`}
          href={downloadPath}
        >
          <Download aria-hidden size={15} /> Download PNG
        </a>
      </div>
      <span aria-live="polite" className={styles.status} role="status">{status}</span>
    </div>
  );
}
