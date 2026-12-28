import "server-only";

import { CountyNeighborsSelector } from "./county-neighbors-selector";
import { getCountyNeighbors } from "@/lib/county-neighbors";

export function CountyNeighbors({ fips }: { fips: string }) {
  const result = getCountyNeighbors(fips);
  if (!result) {
    return null;
  }

  return (
    <CountyNeighborsSelector
      county={result.county}
      neighbors={result.neighbors}
      source={result.source}
    />
  );
}

