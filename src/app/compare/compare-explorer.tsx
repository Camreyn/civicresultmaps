"use client";

import { recordAction } from "@/app/explorer-actions";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  Search,
} from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { countyPins, maxCountyPins } from "@/lib/county-pins";
import { PinButton, PinnedPanel } from "./pinned-panel";
import { ResultSharing } from "../result-sharing";
import { supportedPresidentialYears as comparisonYears } from "@/lib/api-version";
import { usStateOptions } from "@/lib/us-states";
import { comparisonCitations, readComparison, type ComparisonData, type ComparisonRow, type ElectionSnapshot } from "./comparison-response";
import styles from "./compare.module.css";

const directions = [
  { label: "All comparable counties", value: "all" },
  { label: "Red → blue flips", value: "red_to_blue" },
  { label: "Blue → red flips", value: "blue_to_red" },
  { label: "No party flip", value: "no_flip" },
] as const;

type DirectionFilter = (typeof directions)[number]["value"];
type MapMode = "flip" | "swing";
type Confidence = "exact" | "derived" | "partial" | "proxy" | "unavailable";
type SortKey = "county" | "state" | "direction" | "swing" | "fromTotal" | "toTotal" | "voteChange" | "confidence";
type SortOrder = "asc" | "desc";

export type CompareInitialState = {
  direction?: string;
  fips?: string;
  mapMode?: string;
  pins?: string;
  from?: string;
  order?: string;
  page?: string;
  pageSize?: string;
  query?: string;
  sort?: string;
  state?: string;
  to?: string;
};

type NationalFeature = {
  geometry: {
    coordinates: unknown;
    type: "Polygon" | "MultiPolygon";
  };
  properties: {
    GEOID: string;
    NAME: string;
    STATE: string;
  };
  type: "Feature";
};

type FeatureCollection = {
  features: NationalFeature[];
  metadata?: {
    featureCount?: number;
  };
  type: "FeatureCollection";
};

type Point = [number, number];

type ComparisonResponse =
  | { key: string; status: "ready"; data: ComparisonData }
  | { key: string; status: "error"; message: string };

const noRows: ComparisonRow[] = [];

function normalizePair(fromValue?: string, toValue?: string) {
  const from = Number(fromValue);
  const to = Number(toValue);
  const hasFrom = comparisonYears.some((year) => year === from);
  const hasTo = comparisonYears.some((year) => year === to);
  return hasFrom && hasTo && from < to ? { from, to } : { from: 2020, to: 2024 };
}

function normalizeDirectionFilter(value?: string): DirectionFilter {
  const normalized = String(value ?? "").replaceAll("-", "_") as DirectionFilter;
  return directions.some((entry) => entry.value === normalized) ? normalized : "all";
}

function normalizeMapMode(value?: string): MapMode {
  return value === "swing" ? "swing" : "flip";
}

function normalizeSort(value?: string): SortKey {
  const valid: SortKey[] = ["county", "state", "direction", "swing", "fromTotal", "toTotal", "voteChange", "confidence"];
  return valid.includes(value as SortKey) ? value as SortKey : "swing";
}

function clampInteger(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function formatNumber(value: number | null | undefined) {
  return value == null ? "Unavailable" : Math.round(value).toLocaleString("en-US");
}

function formatPct(value: number | null | undefined, digits = 1) {
  return value == null ? "Unavailable" : `${Math.abs(value).toFixed(digits)}%`;
}

function signedNumber(value: number | null | undefined) {
  if (value == null) return "Unavailable";
  return `${value > 0 ? "+" : ""}${Math.round(value).toLocaleString("en-US")}`;
}

function marginLabel(snapshot: ElectionSnapshot) {
  if (snapshot.demMarginPct == null) return "Margin unavailable";
  if (snapshot.demMarginPct === 0) return "Tied";
  return `${snapshot.demMarginPct > 0 ? "D" : "R"} +${formatPct(snapshot.demMarginPct)}`;
}

function swingLabel(value: number | null) {
  if (value == null) return "Swing unavailable";
  if (value === 0) return "No net swing";
  return `${value > 0 ? "D" : "R"} +${Math.abs(value).toFixed(2)} pp swing`;
}

function directionLabel(row: ComparisonRow) {
  if (row.direction === "red_to_blue") return "Red → blue";
  if (row.direction === "blue_to_red") return "Blue → red";
  if (row.from.winner === "blue" && row.to.winner === "blue") return "Held blue";
  if (row.from.winner === "red" && row.to.winner === "red") return "Held red";
  return row.from.winner === row.to.winner ? "Tied both years" : `Tie in ${row.from.winner === "tie" ? row.from.year : row.to.year}`;
}

function directionClass(row: ComparisonRow) {
  if (row.direction === "red_to_blue") return styles.redToBlue;
  if (row.direction === "blue_to_red") return styles.blueToRed;
  if (row.from.winner === "tie") return styles.tie;
  if (row.to.winner === "blue") return styles.heldBlue;
  if (row.to.winner === "red") return styles.heldRed;
  return styles.tie;
}

function confidenceRank(value: Confidence) {
  return { exact: 0, derived: 1, proxy: 2, partial: 3, unavailable: 4 }[value];
}

function compareNullable(left: number | null, right: number | null) {
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return left - right;
}

function compareRows(left: ComparisonRow, right: ComparisonRow, sort: SortKey) {
  if (sort === "county") return left.county.localeCompare(right.county) || left.state.localeCompare(right.state);
  if (sort === "state") return left.state.localeCompare(right.state) || left.county.localeCompare(right.county);
  if (sort === "direction") return directionLabel(left).localeCompare(directionLabel(right));
  if (sort === "swing") return compareNullable(left.marginSwingPct, right.marginSwingPct);
  if (sort === "fromTotal") return compareNullable(left.from.totalVotes, right.from.totalVotes);
  if (sort === "toTotal") return compareNullable(left.to.totalVotes, right.to.totalVotes);
  if (sort === "voteChange") return compareNullable(left.totalVoteChange, right.totalVoteChange);
  return confidenceRank(left.confidence) - confidenceRank(right.confidence);
}

function flattenCoordinates(coordinates: unknown): Point[] {
  if (!Array.isArray(coordinates)) return [];
  if (coordinates.length >= 2 && typeof coordinates[0] === "number" && typeof coordinates[1] === "number") {
    return [[coordinates[0], coordinates[1]]];
  }
  return coordinates.flatMap((item) => flattenCoordinates(item));
}

function normalizeAlaskaLongitude([longitude, latitude]: Point): Point {
  return [longitude > 0 ? longitude - 360 : longitude, latitude];
}

function albers([longitude, latitude]: Point): Point {
  const radians = Math.PI / 180;
  const phi1 = 29.5 * radians;
  const phi2 = 45.5 * radians;
  const phi0 = 37.5 * radians;
  const lambda0 = -96 * radians;
  const phi = latitude * radians;
  const lambda = longitude * radians;
  const n = (Math.sin(phi1) + Math.sin(phi2)) / 2;
  const c = Math.cos(phi1) ** 2 + 2 * n * Math.sin(phi1);
  const rho = Math.sqrt(Math.max(0, c - 2 * n * Math.sin(phi))) / n;
  const rho0 = Math.sqrt(c - 2 * n * Math.sin(phi0)) / n;
  const theta = n * (lambda - lambda0);
  return [rho * Math.sin(theta), rho0 - rho * Math.cos(theta)];
}

function projectedBounds(points: Point[]) {
  return points.reduce(
    (bounds, [x, y]) => ({
      maxX: Math.max(bounds.maxX, x),
      maxY: Math.max(bounds.maxY, y),
      minX: Math.min(bounds.minX, x),
      minY: Math.min(bounds.minY, y),
    }),
    { maxX: Number.NEGATIVE_INFINITY, maxY: Number.NEGATIVE_INFINITY, minX: Number.POSITIVE_INFINITY, minY: Number.POSITIVE_INFINITY },
  );
}

function fitProjector(points: Point[], box: { height: number; width: number; x: number; y: number }) {
  const bounds = projectedBounds(points);
  const sourceWidth = bounds.maxX - bounds.minX || 1;
  const sourceHeight = bounds.maxY - bounds.minY || 1;
  const scale = Math.min(box.width / sourceWidth, box.height / sourceHeight);
  const offsetX = box.x + (box.width - sourceWidth * scale) / 2;
  const offsetY = box.y + (box.height - sourceHeight * scale) / 2;
  return ([x, y]: Point): Point => [
    offsetX + (x - bounds.minX) * scale,
    offsetY + (bounds.maxY - y) * scale,
  ];
}

function makeNationalProjector(features: NationalFeature[]) {
  const conusCoordinates = features
    .filter((feature) => feature.properties.STATE !== "AK" && feature.properties.STATE !== "HI")
    .flatMap((feature) => flattenCoordinates(feature.geometry.coordinates));
  const alaskaCoordinates = features
    .filter((feature) => feature.properties.STATE === "AK")
    .flatMap((feature) => flattenCoordinates(feature.geometry.coordinates).map(normalizeAlaskaLongitude));
  const hawaiiCoordinates = features
    .filter((feature) => feature.properties.STATE === "HI")
    .flatMap((feature) => flattenCoordinates(feature.geometry.coordinates));
  const conusFit = fitProjector(conusCoordinates.map(albers), { height: 470, width: 964, x: 18, y: 18 });
  const alaskaRaw = (point: Point): Point => [point[0] * Math.cos(61 * Math.PI / 180), point[1]];
  const hawaiiRaw = (point: Point): Point => [point[0] * Math.cos(20.5 * Math.PI / 180), point[1]];
  const alaskaFit = fitProjector(alaskaCoordinates.map(alaskaRaw), { height: 145, width: 250, x: 26, y: 448 });
  const hawaiiFit = fitProjector(hawaiiCoordinates.map(hawaiiRaw), { height: 74, width: 178, x: 302, y: 520 });

  return (state: string, point: Point): Point => {
    if (state === "AK") return alaskaFit(alaskaRaw(normalizeAlaskaLongitude(point)));
    if (state === "HI") return hawaiiFit(hawaiiRaw(point));
    return conusFit(albers(point));
  };
}

function polygonRings(feature: NationalFeature): Point[][] {
  if (feature.geometry.type === "Polygon") {
    return feature.geometry.coordinates as Point[][];
  }
  return (feature.geometry.coordinates as Point[][][]).flat();
}

function makeFeaturePath(feature: NationalFeature, project: (state: string, point: Point) => Point) {
  return polygonRings(feature)
    .map((ring) => ring.map((point, index) => {
      const [x, y] = project(feature.properties.STATE, point);
      return `${index ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join(" ").concat(" Z"))
    .join(" ");
}

function mixHex(left: string, right: string, amount: number) {
  const parse = (hex: string) => hex.slice(1).match(/.{2}/g)!.map(value => Number.parseInt(value, 16));
  const from = parse(left);
  const to = parse(right);
  return `#${from.map((value, index) => Math.round(value + (to[index] - value) * amount).toString(16).padStart(2, "0")).join("")}`;
}

function swingFill(row: ComparisonRow | undefined, scale: number) {
  if (!row) return "#252a28";
  if (row.marginSwingPct == null) return "#505652";
  if (row.marginSwingPct === 0) return "#b8964e";
  const amount = Math.max(0.18, Math.min(1, Math.abs(row.marginSwingPct) / scale));
  return row.marginSwingPct > 0
    ? mixHex("#173957", "#4f95e8", amount)
    : mixHex("#4c272b", "#d65b5f", amount);
}

function mapFill(row: ComparisonRow | undefined, mapMode: MapMode, swingScale: number) {
  if (mapMode === "swing") return swingFill(row, swingScale);
  if (!row) return "#252a28";
  if (row.direction === "red_to_blue") return "#4f95e8";
  if (row.direction === "blue_to_red") return "#d65b5f";
  if (row.from.winner === "tie") return "#b8964e";
  if (row.to.winner === "blue") return "#294f79";
  if (row.to.winner === "red") return "#6f383c";
  return "#b8964e";
}

function voteBlock(snapshot: ElectionSnapshot) {
  const turnout = snapshot.turnout;
  return (
    <div className={styles.voteBlock}>
      <span><i className={styles.demDot} />{snapshot.demCandidate}: <strong>{formatNumber(snapshot.demVotes)}</strong></span>
      <span><i className={styles.repDot} />{snapshot.repCandidate}: <strong>{formatNumber(snapshot.repVotes)}</strong></span>
      <span>Other: <strong>{formatNumber(snapshot.otherVotes)}</strong></span>
      <span>Total presidential votes: <strong>{formatNumber(snapshot.totalVotes)}</strong></span>
      <span>Ballots cast: <strong>{formatNumber(turnout?.ballotsCast)}</strong></span>
      <span>Turnout rate: <strong>{formatPct(turnout?.turnoutPct)}</strong></span>
      {turnout?.denominatorNote && <small>{turnout.denominatorNote}</small>}
      <small>{marginLabel(snapshot)}</small>
    </div>
  );
}

function SortButton({
  activeSort,
  children,
  column,
  order,
  onSort,
}: {
  activeSort: SortKey;
  children: React.ReactNode;
  column: SortKey;
  onSort: (column: SortKey) => void;
  order: SortOrder;
}) {
  const active = activeSort === column;
  return (
    <button
      aria-label={`Sort by ${String(children)}${active ? `, currently ${order === "asc" ? "ascending" : "descending"}` : ""}`}
      className={active ? styles.activeSort : undefined}
      onClick={() => onSort(column)}
      type="button"
    >
      {children}
      <span aria-hidden>{active ? (order === "asc" ? "↑" : "↓") : "↕"}</span>
    </button>
  );
}

export function CompareExplorer({ initialState }: { initialState: CompareInitialState }) {
  const initialPair = normalizePair(initialState.from, initialState.to);
  const requestedState = (initialState.state ?? "").toUpperCase();
  const initialStateCode = usStateOptions.some(([code]) => code === requestedState) ? requestedState : "";
  const [fromYear, setFromYear] = useState<number>(initialPair.from);
  const requestedFips = initialState.fips ?? "";
  const initialFips = /^\d{5}$/.test(requestedFips) ? requestedFips : null;
  const [toYear, setToYear] = useState<number>(initialPair.to);
  const [mapMode, setMapMode] = useState<MapMode>(normalizeMapMode(initialState.mapMode));
  const [direction, setDirection] = useState<DirectionFilter>(normalizeDirectionFilter(initialState.direction));
  const [state, setState] = useState(initialStateCode);
  const [query, setQuery] = useState(initialState.query ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(initialState.query ?? "");
  const [sort, setSort] = useState<SortKey>(normalizeSort(initialState.sort));
  const [order, setOrder] = useState<SortOrder>(initialState.order === "asc" ? "asc" : "desc");
  const [page, setPage] = useState(clampInteger(initialState.page, 1, 1, 10000));
  const [pageSize, setPageSize] = useState(clampInteger(initialState.pageSize, 50, 25, 100));
  const [response, setResponse] = useState<ComparisonResponse | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [features, setFeatures] = useState<NationalFeature[]>([]);
  const [geometryError, setGeometryError] = useState("");
  const [geometryRetry, setGeometryRetry] = useState(0);
  const [selectedFips, setSelectedFips] = useState<string | null>(initialFips);
  const [pins, setPins] = useState(() => countyPins(initialState.pins));
  const pushHistory = useRef(false);
  // Pinning an already visible row is local. Include the current list in the
  // next filter/year request so out-of-filter pins share its revision.
  const requestedPins = useEffectEvent(() => pins.join(","));
  const [focusedFips, setFocusedFips] = useState<string | null>(null);
  const pathRefs = useRef(new Map<string, SVGPathElement>());

  useEffect(() => {
    const controller = new AbortController();
    fetch("/data/national-counties.geojson", { cache: "force-cache", signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Geometry request returned ${response.status}.`);
        return response.json() as Promise<FeatureCollection>;
      })
      .then((collection) => {
        const loaded = Array.isArray(collection.features) ? collection.features : [];
        if (loaded.length !== 3144) {
          throw new Error(`National geometry contains ${loaded.length.toLocaleString()} features; expected 3,144.`);
        }
        if (!controller.signal.aborted) setFeatures(loaded);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setGeometryError(error.message);
      });
    return () => controller.abort();
  }, [geometryRetry]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timeout);
  }, [query]);

  const apiParameters = useMemo(() => {
    const params = new URLSearchParams({
      direction,
      from: String(fromYear),
      limit: "5000",
      offset: "0",
      to: String(toYear),
      view: "compact",
    });
    if (state) params.set("state", state);
    if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
    return params;
  }, [debouncedQuery, direction, fromYear, state, toYear]);

  const searchPending = query.trim() !== debouncedQuery.trim();
  const requestKey = `${refreshKey}:${apiParameters}`;
  // A render with new filters precedes effect cleanup. Expose one matching
  // response (or none) to every surface, including during the search debounce.
  const current = !searchPending && response?.key === requestKey ? response : null;
  const data = current?.status === "ready" ? current.data : null;
  const rows = data?.rows ?? noRows;
  const summary = data?.summary;
  const coverage = data?.coverage;
  const pending = current === null;
  const statusText = pending ? "Loading…" : "Unavailable";

  useEffect(() => {
    if (searchPending) return;
    const controller = new AbortController();
    const { signal } = controller;
    const params = new URLSearchParams(apiParameters);
    const ids = requestedPins();
    if (ids) params.set("pins", ids);
    async function load() {
      try {
        const result = await fetch(`/api/flips?${params}`, { signal });
        if (!result.ok) throw new Error(`Comparison request failed (${result.status}).`);
        const payload: unknown = await result.json();
        if (signal.aborted) return;
        setResponse({ key: requestKey, status: "ready", data: readComparison(payload, params) });
      } catch (error) {
        if (!signal.aborted) setResponse({
          key: requestKey, status: "error",
          message: error instanceof Error ? error.message : "Comparison data could not be loaded.",
        });
      }
    }
    void load();
    return () => controller.abort();
  }, [apiParameters, requestKey, searchPending]);

  const viewQuery = useMemo(() => {
    const params = new URLSearchParams({
      direction,
      from: String(fromYear),
      order,
      page: String(page),
      pageSize: String(pageSize),
      sort,
      to: String(toYear),
    });
    if (mapMode === "swing") params.set("mapMode", mapMode);
    if (state) params.set("state", state);
    if (query.trim()) params.set("q", query.trim());
    if (selectedFips) params.set("fips", selectedFips);
    if (pins.length) params.set("pins", pins.join(","));
    return params.toString();
  }, [direction, fromYear, mapMode, order, page, pageSize, pins, query, selectedFips, sort, state, toYear]);

  useEffect(() => {
    window.history[pushHistory.current ? "pushState" : "replaceState"](null, "", `/compare?${viewQuery}`);
    pushHistory.current = false;
  }, [viewQuery]);

  useEffect(() => {
    function restore() {
      if (window.location.pathname !== "/compare") return;
      const p = new URLSearchParams(window.location.search);
      const pair = normalizePair(p.get("from") ?? "", p.get("to") ?? "");
      const code = p.get("state") ?? "";
      const fips = p.get("fips") ?? "";
      pushHistory.current = false;
      setFromYear(pair.from);
      setToYear(pair.to);
      setMapMode(normalizeMapMode(p.get("mapMode") ?? ""));
      setDirection(normalizeDirectionFilter(p.get("direction") ?? ""));
      setState(usStateOptions.some(([key]) => key === code) ? code : "");
      setQuery(p.get("q") ?? "");
      setDebouncedQuery(p.get("q") ?? "");
      setPage(clampInteger(p.get("page") ?? undefined, 1, 1, 10000));
      setPageSize(clampInteger(p.get("pageSize") ?? undefined, 50, 25, 100));
      setOrder(p.get("order") === "asc" ? "asc" : "desc");
      setSort(normalizeSort(p.get("sort") ?? ""));
      setSelectedFips(/^\d{5}$/.test(fips) ? fips : null);
      setFocusedFips(null);
      setPins(countyPins(p.get("pins")));
      setRefreshKey(key => key + 1);
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  function resetView() {
    setPage(1);
    setSelectedFips(null);
    setFocusedFips(null);
    setRefreshKey(key => key + 1);
  }

  function selectMapMode(next: MapMode) {
    if (next === mapMode) return;
    pushHistory.current = true;
    setMapMode(next);
  }

  const sortedRows = useMemo(() => [...rows].sort((left, right) => {
    const compared = compareRows(left, right, sort);
    return order === "asc" ? compared : -compared;
  }), [order, rows, sort]);
  const pageCount = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const effectivePage = Math.min(page, pageCount);
  const visibleRows = sortedRows.slice((effectivePage - 1) * pageSize, effectivePage * pageSize);
  const rowsByFips = useMemo(() => new Map(rows.map((row) => [row.fips, row])), [rows]);
  const swingScale = useMemo(() => Math.max(1, ...rows
    .map((row) => row.marginSwingPct == null ? 0 : Math.abs(row.marginSwingPct))), [rows]);
  function inspectCounty(fips: string) {
    recordAction("county_select");
    setSelectedFips(fips);
  }

  function togglePin(fips: string) {
    const removing = pins.includes(fips);
    if (!removing && (!data || pins.length >= maxCountyPins)) return;
    if (!removing) recordAction("comparison_pin");
    pushHistory.current = true;
    setPins(removing ? pins.filter(id => id !== fips) : [...pins, fips]);
    if (!removing && !rowsByFips.has(fips)) setRefreshKey(key => key + 1);
  }
  const selectedRow = selectedFips ? rowsByFips.get(selectedFips) : undefined;
  const selectedFeature = selectedFips ? features.find((feature) => feature.properties.GEOID === selectedFips) : undefined;
  const mapFeatures = useMemo(() => {
    if (!features.length) return [];
    const projector = makeNationalProjector(features);
    return features.map((feature) => ({
      feature,
      fips: feature.properties.GEOID,
      path: makeFeaturePath(feature, projector),
    }));
  }, [features]);
  const activeMapFips = focusedFips ?? rows[0]?.fips ?? mapFeatures[0]?.fips ?? null;

  useEffect(() => {
    if (data && page !== effectivePage) setPage(effectivePage);
  }, [data, effectivePage, page]);

  const csvUrl = useMemo(() => {
    const params = new URLSearchParams(apiParameters);
    params.set("format", "csv");
    return `/api/flips?${params.toString()}`;
  }, [apiParameters]);

  function handleSort(column: SortKey) {
    if (sort === column) {
      setOrder((current) => current === "asc" ? "desc" : "asc");
    } else {
      setSort(column);
      setOrder(column === "county" || column === "state" || column === "direction" ? "asc" : "desc");
    }
    setPage(1);
  }

  function moveMapFocus(fips: string, change: number) {
    const currentIndex = mapFeatures.findIndex((entry) => entry.fips === fips);
    const nextIndex = Math.min(mapFeatures.length - 1, Math.max(0, currentIndex + change));
    const nextFips = mapFeatures[nextIndex]?.fips;
    if (nextFips) {
      setFocusedFips(nextFips);
      setSelectedFips(nextFips);
      pathRefs.current.get(nextFips)?.focus();
    }
  }

  const unavailableCount = coverage ? coverage.canonicalRegistryRows - coverage.matchedCanonicalRows : null;
  const geographicScope = state || "US";

  return (
    <div className={styles.explorer}>
      <section className={styles.controls} aria-label="Comparison filters">
        <label>
          <span>Start year</span>
          <select
            aria-label="Comparison start year"
            onChange={(event) => {
              recordAction("comparison_year_change");
              setFromYear(Number(event.target.value));
              pushHistory.current = pins.length > 0;
              resetView();
            }}
            value={fromYear}
          >
            {comparisonYears.map((year) => (
              <option disabled={year >= toYear} key={year} value={year}>{year}</option>
            ))}
          </select>
        </label>
        <label>
          <span>End year</span>
          <select
            aria-label="Comparison end year"
            onChange={(event) => {
              recordAction("comparison_year_change");
              setToYear(Number(event.target.value));
              pushHistory.current = pins.length > 0;
              resetView();
            }}
            value={toYear}
          >
            {comparisonYears.map((year) => (
              <option disabled={year <= fromYear} key={year} value={year}>{year}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Outcome</span>
          <select value={direction} onChange={(event) => { setDirection(event.target.value as DirectionFilter); resetView(); }}>
            {directions.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
          </select>
        </label>
        <label>
          <span>State</span>
          <select value={state} onChange={(event) => { setState(event.target.value); resetView(); }}>
            <option value="">All states + DC</option>
            {usStateOptions.map(([stateCode]) => <option key={stateCode} value={stateCode}>{stateCode}</option>)}
          </select>
        </label>
        <label className={styles.searchLabel}>
          <span>County or FIPS</span>
          <span className={styles.searchInput}>
            <Search aria-hidden size={16} />
            <input
              aria-label="Search county name or FIPS"
              onChange={(event) => { setQuery(event.target.value); resetView(); }}
              placeholder="e.g. Erie or 42049"
              type="search"
              value={query}
            />
          </span>
        </label>
        <div className={styles.controlActions}>
          <ResultSharing href={`/compare?${viewQuery}`} />
          {data ? (
            <a href={csvUrl} download><Download aria-hidden size={15} />Export CSV</a>
          ) : (
            <button disabled type="button"><Download aria-hidden size={15} />Export CSV</button>
          )}
          <button aria-label="Refresh comparison data" onClick={() => setRefreshKey((value) => value + 1)} type="button">
            <RefreshCw aria-hidden size={15} />
            Refresh
          </button>
        </div>
      </section>

      <PinnedPanel pins={pins} toggle={togglePin} from={fromYear} to={toYear} data={data}
        rows={rowsByFips} features={features} pending={pending} viewQuery={viewQuery} />

      <section className={styles.metrics} aria-label="Comparison summary" aria-busy={pending} data-unavailable={current?.status === "error"}>
        {[
          { label: "Comparable", value: summary?.matchedCount, hint: query.trim() ? "search matches" : `${geographicScope} county matches` },
          { label: "Red → blue", value: summary?.redToBlue, hint: "party flips", style: styles.metricBlue },
          { label: "Blue → red", value: summary?.blueToRed, hint: "party flips", style: styles.metricRed },
          { label: "No party flip", value: summary?.noFlip, hint: "includes ties" },
          { label: "Not comparable", value: unavailableCount, hint: `${geographicScope} coverage, before filters`, style: unavailableCount ? styles.metricWarn : undefined },
        ].map(metric => (
          <article className={metric.style} key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value?.toLocaleString() ?? statusText}</strong>
            <small>{metric.hint}</small>
          </article>
        ))}
      </section>

      {coverage && (coverage.caveats.length > 0 || unavailableCount) ? (
        <aside className={styles.coverageNote}>
          <AlertTriangle aria-hidden size={18} />
          <div>
            <strong>County coverage · {fromYear} to {toYear}</strong>
            <p>
              {coverage.matchedCanonicalRows.toLocaleString()} of {coverage.canonicalRegistryRows.toLocaleString()} canonical
              county equivalents have a matched comparison in this scope. The national geometry still includes all 3,144
              current county equivalents, including Alaska rows with no county-grain presidential allocation.
            </p>
            {Boolean(unavailableCount) && (
              <p>
                No matched county record for {fromYear} only: {coverage.missingFromRows.toLocaleString()};{" "}
                {toYear} only: {coverage.missingToRows.toLocaleString()}; both years: {coverage.missingBothRows.toLocaleString()}.{" "}
                Both years present but not comparable: {coverage.notComparableRows.toLocaleString()}.
                A missing match is not zero votes. A local unit’s parent tag alone does not make it a county result.
              </p>
            )}
            {coverage.caveats.length ? (
              <ul>{coverage.caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}</ul>
            ) : null}
          </div>
        </aside>
      ) : null}

      {current?.status === "error" && (
        <div className={styles.error} role="alert">
          <AlertTriangle aria-hidden size={18} />
          <span>Comparison data unavailable. {current.message}</span>
          <button onClick={() => setRefreshKey(key => key + 1)} type="button">Try again</button>
        </div>
      )}
      {geometryError && (
        <div className={styles.error} role="alert">
          <AlertTriangle aria-hidden size={18} />
          <span>Map unavailable. {geometryError}</span>
          <button onClick={() => { setGeometryError(""); setGeometryRetry(key => key + 1); }} type="button">Retry map</button>
        </div>
      )}

      <section className={styles.mapPanel}>
        <header>
          <div>
            <span className={styles.sectionLabel}>Geographic view</span>
            <h2>{fromYear} → {toYear} {mapMode === "swing" ? "county margin swing" : "county movement"}</h2>
          </div>
          <div className={styles.mapHeaderTools}>
            <div className={styles.mapModeControls} aria-label="Map mode" role="group">
              <button
                aria-pressed={mapMode === "flip"}
                className={mapMode === "flip" ? styles.mapModeActive : undefined}
                onClick={() => selectMapMode("flip")}
                type="button"
              >Flip map</button>
              <button
                aria-pressed={mapMode === "swing"}
                className={mapMode === "swing" ? styles.mapModeActive : undefined}
                onClick={() => selectMapMode("swing")}
                type="button"
              >Swing map</button>
            </div>
            {mapMode === "swing" ? (
              <div className={styles.swingLegend} aria-label="Margin swing map legend" role="group">
                <div className={styles.swingLegendBar} />
                <div className={styles.swingLegendLabels}>
                  <span>R −{swingScale.toFixed(2)} pp</span>
                  <span>0 pp</span>
                  <span>D +{swingScale.toFixed(2)} pp</span>
                </div>
                <small>Gold is zero swing; gray is unavailable or filtered. The scale adjusts to the current results.</small>
              </div>
            ) : (
              <div className={styles.legend} aria-label="Map legend">
                <span><i className={styles.legendRedToBlue} />Red → blue</span>
                <span><i className={styles.legendBlueToRed} />Blue → red</span>
                <span><i className={styles.legendHeldBlue} />Held blue</span>
                <span><i className={styles.legendHeldRed} />Held red</span>
                <span><i className={styles.legendTie} />Tie in either year</span>
                <span><i className={styles.legendMissing} />Unavailable / filtered</span>
              </div>
            )}
          </div>
        </header>
        <div className={styles.mapLayout}>
          <div className={styles.mapWrap}>
            {geometryError || current?.status === "error" ? (
              <div className={styles.mapLoading}>{geometryError ? "Map unavailable" : "Comparison unavailable"}</div>
            ) : !features.length || pending ? (
              <div className={styles.mapLoading}><LoaderCircle aria-hidden className={styles.spin} size={24} />{pending ? "Loading comparison…" : "Building national map…"}</div>
            ) : (
              <svg aria-labelledby="national-map-title national-map-description" className={styles.map} role="group" viewBox="0 0 1000 620">
                <title id="national-map-title">U.S. county presidential {mapMode === "swing" ? "margin swing" : "result movement"} from {fromYear} to {toYear}</title>
                <desc id="national-map-description">
                  All 3,144 canonical counties and county equivalents are present. Use Tab to enter the map, arrow keys to move
                  through FIPS order, and Enter or Space to inspect a county.
                </desc>
                <g>
                  {mapFeatures.map(({ feature, fips, path }) => {
                    const row = rowsByFips.get(fips);
                    const selected = selectedFips === fips;
                    const label = row
                      ? `${feature.properties.NAME}, ${feature.properties.STATE}, FIPS ${fips}: ${directionLabel(row)}, ${swingLabel(row.marginSwingPct)}`
                      : `${feature.properties.NAME}, ${feature.properties.STATE}, FIPS ${fips}: no comparison row in the current view`;
                    return (
                      <path
                        aria-label={label}
                        className={selected ? styles.selectedShape : styles.mapShape}
                        d={path}
                        fill={mapFill(row, mapMode, swingScale)}
                        fillRule="evenodd"
                        key={fips}
                        onClick={() => inspectCounty(fips)}
                        onFocus={() => {
                          setFocusedFips(fips);
                          setSelectedFips(fips);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                            event.preventDefault();
                            moveMapFocus(fips, -1);
                          } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                            event.preventDefault();
                            moveMapFocus(fips, 1);
                          } else if (event.key === "Home") {
                            event.preventDefault();
                            moveMapFocus(fips, -mapFeatures.length);
                          } else if (event.key === "End") {
                            event.preventDefault();
                            moveMapFocus(fips, mapFeatures.length);
                          } else if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            inspectCounty(fips);
                          }
                        }}
                        ref={(node) => {
                          if (node) pathRefs.current.set(fips, node);
                          else pathRefs.current.delete(fips);
                        }}
                        role="button"
                        stroke={selected ? "#f4f1ea" : pins.includes(fips) ? "var(--accent)" : "#111412"}
                        strokeWidth={selected || pins.includes(fips) ? 1.6 : 0.55}
                        tabIndex={activeMapFips === fips ? 0 : -1}
                      >
                        <title>{label}</title>
                      </path>
                    );
                  })}
                </g>
              </svg>
            )}
            {data && features.length > 0 && <>
              <span className={styles.insetLabelAlaska}>Alaska</span>
              <span className={styles.insetLabelHawaii}>Hawaii</span>
            </>}
          </div>
          <aside className={styles.mapDetail} aria-live="polite">
            {!data ? <p>{pending ? "Loading county comparisons…" : "County comparisons unavailable."}</p> : selectedFeature || selectedRow ? (
              <>
                <span className={styles.mono}>FIPS {selectedFips}</span>
                <h3>{selectedRow?.county ?? selectedFeature?.properties.NAME}, {selectedRow?.state ?? selectedFeature?.properties.STATE}</h3>
                {selectedFips && <PinButton fips={selectedFips} pins={pins} toggle={togglePin}
                  label={selectedRow?.county ?? selectedFeature?.properties.NAME ?? selectedFips} />}
                {selectedRow ? (
                  <>
                    <span className={`${styles.directionBadge} ${directionClass(selectedRow)}`}>{directionLabel(selectedRow)}</span>
                    <strong className={styles.detailSwing}>{swingLabel(selectedRow.marginSwingPct)}</strong>
                    <div className={styles.detailYears}>
                      <div><span>{selectedRow.from.year}</span><strong>{marginLabel(selectedRow.from)}</strong><small>{formatNumber(selectedRow.from.totalVotes)} votes</small></div>
                      <div><span>{selectedRow.to.year}</span><strong>{marginLabel(selectedRow.to)}</strong><small>{formatNumber(selectedRow.to.totalVotes)} votes</small></div>
                    </div>
                    <span className={`${styles.confidence} ${styles[`confidence${selectedRow.confidence[0].toUpperCase()}${selectedRow.confidence.slice(1)}`]}`}>
                      {selectedRow.confidence} confidence
                    </span>
                    {selectedRow.caveat ? <p>{selectedRow.caveat}</p> : null}
                    <ResultSharing
                      href={`/compare?${viewQuery}`}
                      revision={data.dataRevision}
                      results={comparisonCitations(selectedRow, data.sources)}
                    />
                  </>
                ) : (
                  <>
                    <span className={`${styles.confidence} ${styles.confidenceUnavailable}`}>unavailable in current view</span>
                    <p>
                      This polygon remains on the map even when the selected filters or source geography do not yield a
                      county-level comparison. No result is inferred from another reporting unit.
                    </p>
                  </>
                )}
                <a href={`/county/${selectedFips}?origin=compare&${viewQuery}`}>Open county profile <ExternalLink aria-hidden size={14} /></a>
              </>
            ) : (
              <>
                <span className={styles.mono}>Map inspection</span>
                <h3>Select a county</h3>
                <p>Click a polygon, focus the map with Tab, or choose a table row to inspect its movement and coverage.</p>
              </>
            )}
          </aside>
        </div>
      </section>

      <section className={styles.tablePanel}>
        <header>
          <div>
            <span className={styles.sectionLabel}>Auditable rows</span>
            <h2>Candidate totals and movement</h2>
            <p>
              {summary ? `${summary.selectedCount.toLocaleString()} ${summary.selectedCount === 1 ? "row matches" : "rows match"} the current outcome filter. ` : null}
              Ballots cast and presidential votes are separate measures.
            </p>
          </div>
          <label>
            <span>Rows per page</span>
            <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </header>
        <div className={styles.tableWrap} aria-busy={pending}>
          {pending ? (
            <div className={styles.tableLoading} role="status"><LoaderCircle aria-hidden className={styles.spin} size={20} />Loading comparison rows…</div>
          ) : null}
          <table>
            <thead>
              <tr>
                <th><SortButton activeSort={sort} column="state" onSort={handleSort} order={order}>State</SortButton></th>
                <th><SortButton activeSort={sort} column="county" onSort={handleSort} order={order}>County / FIPS</SortButton></th>
                <th><SortButton activeSort={sort} column="direction" onSort={handleSort} order={order}>Movement</SortButton></th>
                <th><SortButton activeSort={sort} column="fromTotal" onSort={handleSort} order={order}>{fromYear} totals</SortButton></th>
                <th><SortButton activeSort={sort} column="toTotal" onSort={handleSort} order={order}>{toYear} totals</SortButton></th>
                <th><SortButton activeSort={sort} column="swing" onSort={handleSort} order={order}>Margin swing</SortButton></th>
                <th><SortButton activeSort={sort} column="voteChange" onSort={handleSort} order={order}>Vote / turnout change</SortButton></th>
                <th><SortButton activeSort={sort} column="confidence" onSort={handleSort} order={order}>Coverage</SortButton></th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr className={selectedFips === row.fips ? styles.selectedRow : undefined} key={row.fips}>
                  <td><span className={styles.stateCode}>{row.state}</span></td>
                  <td>
                    <button className={styles.countyButton} onClick={() => inspectCounty(row.fips)} type="button">
                      <strong>{row.county}</strong>
                      <span className={styles.mono}>{row.fips}</span>
                    </button>
                    <PinButton fips={row.fips} label={row.county + ", " + row.state} pins={pins} toggle={togglePin} />
                  </td>
                  <td><span className={`${styles.directionBadge} ${directionClass(row)}`}>{directionLabel(row)}</span></td>
                  <td>{voteBlock(row.from)}</td>
                  <td>{voteBlock(row.to)}</td>
                  <td><strong className={!row.marginSwingPct ? undefined : row.marginSwingPct > 0 ? styles.towardBlue : styles.towardRed}>{swingLabel(row.marginSwingPct)}</strong></td>
                  <td>
                    <div className={styles.changeBlock}>
                      <strong>{signedNumber(row.totalVoteChange)} presidential votes</strong>
                      <span>{row.totalVoteChangePct == null ? "Change rate unavailable" : `${row.totalVoteChangePct > 0 ? "+" : row.totalVoteChangePct < 0 ? "−" : ""}${formatPct(row.totalVoteChangePct)} vs. ${fromYear}`}</span>
                      <small>{row.from.turnout && row.to.turnout
                        ? `${signedNumber(row.to.turnout.ballotsCast - row.from.turnout.ballotsCast)} ballots cast`
                        : "Ballot change unavailable"}</small>
                    </div>
                  </td>
                  <td>
                    <span className={`${styles.confidence} ${styles[`confidence${row.confidence[0].toUpperCase()}${row.confidence.slice(1)}`]}`}>{row.confidence}</span>
                    {row.caveat ? <span className={styles.caveat} title={row.caveat}><AlertTriangle aria-hidden size={13} />Caveat</span> : null}
                  </td>
                </tr>
              ))}
              {data && visibleRows.length === 0 ? (
                <tr><td className={styles.emptyRows} colSpan={8}>No comparable county rows match these filters. Try a broader outcome, state, or search.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {data && <footer className={styles.pagination}>
          <span>
            {sortedRows.length ? `${((effectivePage - 1) * pageSize + 1).toLocaleString()}–${Math.min(effectivePage * pageSize, sortedRows.length).toLocaleString()}` : "0"}
            {" "}of {sortedRows.length.toLocaleString()} loaded rows
          </span>
          <div>
            <button aria-label="Previous page" disabled={effectivePage <= 1} onClick={() => setPage(effectivePage - 1)} type="button"><ChevronLeft aria-hidden size={16} /></button>
            <span>Page {effectivePage.toLocaleString()} of {pageCount.toLocaleString()}</span>
            <button aria-label="Next page" disabled={effectivePage >= pageCount} onClick={() => setPage(effectivePage + 1)} type="button"><ChevronRight aria-hidden size={16} /></button>
          </div>
        </footer>}
      </section>
    </div>
  );
}
