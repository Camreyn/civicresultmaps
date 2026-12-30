import {
  currentDataSource, getPublicDataRevision, listEquipmentRows, listHistoricalResultRows,
  listReviewRows, listTurnoutRows,
} from "./data-access";
import { readCompletePublicRows } from "./public-data-pagination";

type Scope = { state: string; year: number; includeReportingUnitIdentity?: boolean };
type Page = { limit: number; offset: number; strict: true };

// Create once per snapshot. Only checks queued BEFORE the SQL starts can
// share a read. Never join an in-flight check: it could predate a page that
// has just finished, defeating that page's after-read fence.
export function createPageRevisionProbe() {
  let queued: ReturnType<typeof getPublicDataRevision> | undefined;
  return () => {
    queued ??= Promise.resolve().then(() => {
      queued = undefined;
      return getPublicDataRevision();
    });
    return queued;
  };
}

// Direct, uncached pages: neither a persistent cache item nor an HTTP default
// limit is an appropriate boundary for an entire state.
function complete<T extends { id: string }>(rows: (page: Page) => Promise<T[]>, revision = getPublicDataRevision) {
  if (currentDataSource() === "seed-fallback") return Promise.resolve<T[]>([]);
  return readCompletePublicRows({ revision, rows });
}

export function listAllReviewRows(input: Scope & { includeMetrics?: boolean }, revision?: typeof getPublicDataRevision) {
  return complete(page => listReviewRows({ ...input, ...page }), revision);
}
export function listAllTurnoutRows(input: Scope, revision?: typeof getPublicDataRevision) {
  return complete(page => listTurnoutRows({ ...input, ...page }), revision);
}
export function listAllHistoricalRows(input: { state: string; year?: number; includeMetrics?: boolean; includeVerification?: boolean }, revision?: typeof getPublicDataRevision) {
  return complete(page => listHistoricalResultRows({ ...input, ...page }), revision);
}
export function listAllEquipmentRows(input: Scope, revision?: typeof getPublicDataRevision) {
  return complete(page => listEquipmentRows({ ...input, ...page }), revision);
}
