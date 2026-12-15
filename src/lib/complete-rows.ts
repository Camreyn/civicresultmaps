import {
  currentDataSource, getPublicDataRevision, listEquipmentRows, listHistoricalResultRows,
  listReviewRows, listTurnoutRows,
} from "./data-access";
import { readCompletePublicRows } from "./public-data-pagination";

type Scope = { state: string; year: number; includeReportingUnitIdentity?: boolean };
type Page = { limit: number; offset: number; strict: true };

// Direct, uncached pages: neither a persistent cache item nor an HTTP default
// limit is an appropriate boundary for an entire state.
function complete<T extends { id: string }>(rows: (page: Page) => Promise<T[]>) {
  if (currentDataSource() === "seed-fallback") return Promise.resolve<T[]>([]);
  return readCompletePublicRows({ revision: getPublicDataRevision, rows });
}

export function listAllReviewRows(input: Scope & { includeMetrics?: boolean }) {
  return complete(page => listReviewRows({ ...input, ...page }));
}
export function listAllTurnoutRows(input: Scope) {
  return complete(page => listTurnoutRows({ ...input, ...page }));
}
export function listAllHistoricalRows(input: { state: string; year?: number; includeMetrics?: boolean; includeVerification?: boolean }) {
  return complete(page => listHistoricalResultRows({ ...input, ...page }));
}
export function listAllEquipmentRows(input: Scope) {
  return complete(page => listEquipmentRows({ ...input, ...page }));
}
