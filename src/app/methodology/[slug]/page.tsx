import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { absoluteUrl, pageMetadata, serializeJsonLd, siteName, siteOrigin } from "@/lib/seo";
import { methodologyArticleBySlug, methodologyArticles } from "@/lib/methodology";
import styles from "../../platform-pages.module.css";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return methodologyArticles.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = methodologyArticleBySlug((await params).slug);
  if (!article) return { title: "Methodology article not found", robots: { index: false, follow: true } };
  return pageMetadata({ title: article.title, description: article.summary, path: `/methodology/${article.slug}` });
}

export default async function MethodologyArticlePage({ params }: Props) {
  const article = methodologyArticleBySlug((await params).slug);
  if (!article) notFound();
  return (
    <main className={styles.shell}>
      <div className={styles.main}>
        <nav aria-label="Breadcrumb"><a href="/methodology">Methodology library</a><span aria-hidden> / </span><span aria-current="page">Article</span></nav>
        <article className={styles.hero}>
          <div>
            <p className={styles.eyebrow}>Methodology article</p>
            <h1>{article.title}</h1>
            <p className={styles.lede}>{article.intro}</p>
            <p className={styles.cardLabel}>Reviewed <time dateTime={article.reviewedOn}>{article.reviewedOn}</time></p>
          </div>
          <aside className={styles.heroCard}>
            <span>Use this with</span>
            <strong>Source + caveat + grain</strong>
            <p>Open the linked source and public app view before sharing a result. Keep the reporting unit and denominator definition attached to the claim.</p>
          </aside>
        </article>
        <div className={styles.grid}>
          {article.sections.map((section) => (
            <section className={styles.card} key={section.heading}>
              <h2>{section.heading}</h2>
              {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              {section.bullets ? <ul>{section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul> : null}
            </section>
          ))}
        </div>
        <section className={styles.callout} aria-labelledby="worked-example">
          <h2 id="worked-example">{article.workedExample.title}</h2>
          <dl>{article.workedExample.rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
          <p><strong>Takeaway:</strong> {article.workedExample.takeaway}</p>
        </section>
        <section className={styles.section} aria-labelledby="app-links">
          <div className={styles.sectionHead}><h2 id="app-links">Continue in Civic Result Maps</h2><p>These links open public, source-aware views.</p></div>
          <ul>{article.appLinks.map((link) => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}</ul>
        </section>
        <section className={styles.section} aria-labelledby="methodology-sources">
          <div className={styles.sectionHead}><h2 id="methodology-sources">Sources and notes</h2><p>Source links are provided for definitions and app provenance; they do not replace a state or county certified artifact.</p></div>
          <ul>{article.sources.map((source) => <li key={source.href}><a href={source.href} target={source.href.startsWith("http") ? "_blank" : undefined} rel={source.href.startsWith("http") ? "noopener noreferrer" : undefined}>{source.label} <span aria-hidden>↗</span></a> — {source.detail}</li>)}</ul>
        </section>
        <p><a href="/methodology">Back to the methodology library</a></p>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd({
        "@context": "https://schema.org", "@type": "Article", headline: article.title, description: article.summary,
        url: absoluteUrl(`/methodology/${article.slug}`), dateModified: article.reviewedOn,
        publisher: { "@type": "Organization", name: siteName, "@id": `${siteOrigin}/#organization` },
        citation: article.sources.map((source) => source.href),
      }) }} />
    </main>
  );
}
