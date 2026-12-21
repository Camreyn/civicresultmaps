import type { MidtermRelease } from "../../../lib/midterm-releases";
import { priorResults } from "../../../lib/midterm-results";

const votes = (n: number) => n.toLocaleString("en-US");
const change = (n: number) => (n > 0 ? "+" : "") + votes(n);
type Row = { id: string; label: string; votes: number };

function VoteTable({ caption, rows, previous }: { caption: string; rows: Row[]; previous?: Row[] }) {
  const before = new Map(previous?.map(row => [row.id, row.votes]));
  return (
    <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Measure</th>
          {previous && <th scope="col">Prior</th>}
          <th scope="col">This report</th>
          {previous && <th scope="col">Change</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map(row => {
          const prior = before.get(row.id);
          return (
            <tr key={row.id}>
              <th scope="row">{row.label}</th>
              {prior !== undefined && <td>{votes(prior)}</td>}
              <td>{votes(row.votes)}</td>
              {prior !== undefined && <td>{change(row.votes - prior)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

type Report = NonNullable<MidtermRelease["results"]>;
function totals(report: Report) {
  return [{ id: ":total", label: "Total votes", votes: report.totalVotes }, ...report.choices];
}

function unitTotals(report: Report) {
  return report.units.map(unit => ({ id: unit.id, label: unit.label, votes: unit.totalVotes }));
}

export function ReleaseResults({ release, prior }: { release: MidtermRelease; prior?: MidtermRelease }) {
  const report = release.results;
  if (!report) return <p>Release metadata only. No vote counts published for this version.</p>;

  const { previous, reason } = priorResults(release, prior);
  const source = release.sourceRevisions.find(item => item.sourceId === report.sourceId)!;
  return (
    <section data-release-results="" aria-label={"Results for " + release.id}>
      <h4>Reported votes · {release.id}</h4>
      <p>
        {report.units.length} of {report.expectedUnits} reporting units included.
        {report.units.length < report.expectedUnits && " Partial coverage; missing units are not counted."}
        {" "}Source: <a href={source.sourceUrl}>{source.authority} · {source.sourceId}</a>.
        {" "}<a href={report.approvalEvidenceUrl}>Publication review</a> (not certification).
      </p>
      {previous ? (
        <p>Change from <a href={"#release-" + previous.releaseId}>{previous.releaseId}</a> to this report,
          using the same units and choices. Positive numbers are increases.</p>
      ) : <p>{reason}</p>}
      <VoteTable caption="Contest votes" rows={totals(report)} previous={previous && totals(previous)} />
      <details>
        <summary>Reporting unit totals ({report.units.length})</summary>
        <VoteTable caption="Votes by reporting unit" rows={unitTotals(report)} previous={previous && unitTotals(previous)} />
      </details>
    </section>
  );
}
