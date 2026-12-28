export type CountyCardImage = {
  alt: string;
  path: string;
};

/** Build the stable 2024 county-result image URL used by metadata and sharing controls. */
export function countyCardImage(fips: string, name: string): CountyCardImage {
  if (!/^\d{5}$/.test(fips)) {
    throw new Error("County card images require a five-digit county FIPS.");
  }

  const displayName = name.trim() || `County ${fips}`;
  return {
    path: `/api/county-social-card?fips=${fips}&year=2024`,
    alt: `${displayName} 2024 presidential county result from Civic Result Maps`,
  };
}
