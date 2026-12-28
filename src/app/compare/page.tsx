import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { MapPinned } from "lucide-react";
import { CompareExplorer, type CompareInitialState } from "./compare-explorer";
import styles from "./compare.module.css";

export const metadata: Metadata = pageMetadata({
  title: "National County Swing & Flip Explorer",
  description:
    "Compare available county presidential results for 2012, 2016, 2020 and 2024, with sources and coverage limits.",
  path: "/compare",
});

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function initialState(params: Record<string, string | string[] | undefined>): CompareInitialState {
  return {
    fips: first(params.fips),
    mapMode: first(params.mapMode),
    pins: first(params.pins),
    direction: first(params.direction),
    from: first(params.from),
    order: first(params.order),
    page: first(params.page),
    pageSize: first(params.pageSize),
    query: first(params.q),
    sort: first(params.sort),
    state: first(params.state),
    to: first(params.to),
  };
}

export default async function ComparePage({ searchParams }: PageProps) {
  const params = await searchParams;

  return (
    <main className={styles.shell}>

      <section className={styles.hero}>
        <div className={styles.eyebrow}>
          <MapPinned aria-hidden size={15} />
          County-level presidential comparisons
        </div>
        <h1>National Swing &amp; Flip Explorer</h1>
        <p>
          Follow the same five-digit Census county identifier across election years, inspect candidate totals and
          margins, and keep missing or non-comparable geography visible instead of silently filling it in.
          {" "}<a href="/methodology/signed-margins-and-swings">How to read margins and swings</a>
        </p>
      </section>

      <CompareExplorer initialState={initialState(params)} />
    </main>
  );
}
