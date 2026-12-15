export const maxCountyPins = 4;

export function countyPins(value?: string | null) {
  const ids = (value ?? "").split(",").filter(id => /^\d{5}$/.test(id));
  return Array.from(new Set(ids)).slice(0, maxCountyPins);
}
