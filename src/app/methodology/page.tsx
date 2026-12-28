import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { methodologyArticles } from "@/lib/methodology";
import styles from "../platform-pages.module.css";

export const metadata: Metadata = pageMetadata({
  title: "Methodology Library",
  description: "Plain-language, source-linked guides to signed margins, turnout denominators, source status, and missing election results.",
  path: "/methodology",
});

export default function MethodologyPage() {
  return (
    <main className={styles.shell}>
      <div className={styles.main}>
        <section className={styles.hero}>
          <div>
            <p className={styles.eyebrow}>Public review guide</p>
            <h1>Methodology, in plain language.</h1>
            <p className={styles.lede}>Short, source-linked articles for reading margins, turnout denominators, and coverage status without overclaiming what the data can show.</p>
          </div>
          <aside className={styles.heroCard}>
            <span>Reviewed</span>
            <strong><time dateTime="2026-12-27">December 27, 2026</time></strong>
            <p>Definitions follow the workspace glossary. Each article includes a worked example, source links, and public app paths.</p>
          </aside>
        </section>
        <section className={styles.grid} aria-label="Methodology articles">
          {methodologyArticles.map((article) => (
            <article className={styles.card} key={article.slug}>
              <span className={styles.cardLabel}>Reviewed {article.reviewedOn}</span>
              <h2><a href={`/methodology/${article.slug}`}>{article.title}</a></h2>
              <p>{article.summary}</p>
              <a className={styles.secondaryButton} href={`/methodology/${article.slug}`}>Read article <span aria-hidden>→</span></a>
            </article>
          ))}
        </section>
        <section className={styles.callout}>
          <strong>Interpretation boundary:</strong> Civic Result Maps uses advisory indicators to prioritize human review. They are not proof of fraud, tampering, or misconduct; missing results are not zero votes.
        </section>
      </div>
    </main>
  );
}
