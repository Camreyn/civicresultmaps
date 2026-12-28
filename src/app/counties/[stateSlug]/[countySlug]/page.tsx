import { notFound } from "next/navigation";
import { CountyCardShare } from "@/app/county-card-share";
import { countyCardImage } from "@/lib/county-card";
import { pageMetadata, publicSourceUrl } from "@/lib/seo";
import { stateBySlug, countyBySlug, countyElectionPath, stateElectionPath } from "@/lib/seo-geography";
import { loadCountyLandingCoverage } from "@/lib/seo-data";
import { CountyMapLink, Landing, LinkDirectory } from "@/app/seo/landing";
type Props = { params: Promise<{ stateSlug: string; countySlug: string }> };
// Only registry facts and link availability are shared; vote totals live on separate routes.
export const dynamic = "force-static";
export const revalidate = 300;
export function generateStaticParams() { return []; }
async function geography({ params }: Props) {
  const { stateSlug, countySlug } = await params;
  const state = stateBySlug(stateSlug); const county = state && countyBySlug(state.code, countySlug);
  if (!state || !county) notFound(); return { state, county };
}
export async function generateMetadata(props: Props) {
  const { state, county } = await geography(props);
  return pageMetadata({ title: `${county.displayName}, ${state.code} election data and geography`, description: `Find ${county.displayName}, ${state.name} election-data links, canonical FIPS ${county.fips}, source context, and geography caveats.`, path: county.path,
    image: countyCardImage(county.fips, county.displayName) });
}
export default async function CountyLandingPage(props: Props) {
  const { state, county } = await geography(props);
  const coverage = await loadCountyLandingCoverage(state.code, county.jurisdictionTag);
  const source = publicSourceUrl(county.source);
  return <Landing title={`${county.displayName}, ${state.code} election data`} description={`A geography guide to ${county.displayName}, ${state.name}, and the available source-linked election records.`}
    breadcrumbs={[{ name: "Home", path: "/" }, { name: "Counties", path: "/counties" }, { name: state.name, path: `/counties/${state.slug}` }, { name: county.displayName, path: county.path }]}>
    {coverage?.county && <CountyMapLink state={state.code} fips={county.fips} name={county.displayName} />}
    <h2>Geography and coverage</h2>
    <p>Canonical FIPS: <code>{county.fips}</code>. Registry tag: <code>{county.jurisdictionTag}</code>. Administrative level: {county.level.replaceAll("_", " ")}.</p>
    <p>{county.caveat || "Election reporting units and historical geography may differ from current Census county boundaries."}</p>
    <p>{source ? <a data-action-link="source" href={source}>Geography source</a> : county.source} · <a href={`/api/jurisdictions?state=${state.code}&fips=${county.fips}`}>Canonical registry record (JSON)</a></p>
    {coverage === null ? <p>Result availability could not be verified.</p> :
      !coverage.county ? <p>No explicitly tagged county-grain 2024 presidential results are currently available for this geography. Do not infer totals from town, district, or statewide rows.</p> : null}
    <LinkDirectory items={[
      ...(coverage?.county ? [{ name: "2024 presidential election results", path: countyElectionPath(county) }] : []),
      { name: "Detailed multi-year county profile", path: `/county/${county.fips}` },
      { name: `${state.name} county directory`, path: `/counties/${state.slug}` },
      ...(coverage?.state ? [{ name: `${state.name} 2024 presidential results`, path: stateElectionPath(state) }] : []),
    ]} />
    <CountyCardShare fips={county.fips} path={county.path} />
  </Landing>;
}
