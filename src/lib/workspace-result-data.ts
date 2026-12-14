import { listResults } from "./api";
import type { SupportedPresidentialYear } from "./api-version";
import { loadPresidentialDisplay } from "./election-data";

export function loadDisplayResults(state: string, year: SupportedPresidentialYear) {
  return loadPresidentialDisplay({ state, year }, listResults);
}
