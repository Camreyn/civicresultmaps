"use client";

import { recordAction } from "@/app/explorer-actions";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { ResultSharing } from "./result-sharing";
import { citeMapRow, mapResultHref, resultSources, sharedUnit } from "@/lib/result-sharing";
import { ChevronDown, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ExternalLink, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eli5 } from "./eli5";
import { countyFill, equipmentFeatureGroupLabel, equipmentFill, equipmentGroupLabel, featureJurisdictionTag, featureName, isDemocraticWinner, isRepublicanWinner, methodShare, normalizeName, resultNameForFeature, type GeoFeature } from "@/lib/workspace-map-paint";
import type { CountyVoteRace } from "@/lib/county-vote-races";
import { mapProfileHref, resultCountyFips } from "@/lib/county-navigation";
import { ResultSourceChain } from "./result-source-chain";
import type { VoteMethodAggregate, VoteMethodLayer } from "@/lib/vote-method-summary";
import type { SupportedPresidentialYear } from "@/lib/api-version";
import { formatIndicatorScopeSummary, presentIndicatorScope, summarizeIndicatorScopes } from "@/lib/indicator-presentation";
import { hasBaseResultGeometry } from "@/lib/map-geometry";
import { boundaryKeyIndex, activeMapSelection, mapResultIndex, type MapSelection } from "@/lib/map-selection";
import {
  affectedLocationText,
  securityCountExplanation,
  securityIncidentSummaryText,
  summarizeSecurityIncidents,
  threatCountBasisText,
  threatCountText,
} from "@/lib/security-incident-summary";
import { candidateNamesForYear } from "@/lib/state-year-results";
import type {
  AnalysisIndicator,
  EquipmentRowSummary,
  ResultRow,
  ReviewRowSummary,
  SecurityIncidentSummary,
  SourceSummary,
} from "@/lib/types";
import { notifyWorkspaceContextChange, type WorkspaceMapMode } from "@/lib/workspace-navigation";
import { outcomeText, indexResultIndicators } from "./results/table-model";
import { ResultsTable } from "./results/results-table";

type ResultsExplorerProps = {
  dataRevision: string;
  countyVoteRaces: CountyVoteRace[];
  countyLabel: string;
  electionYear: SupportedPresidentialYear;
  initialFips?: string;
  initialMapMode?: MapMode;
  equipmentRows: EquipmentRowSummary[];
  securityIncidents: SecurityIncidentSummary[];
  indicators: AnalysisIndicator[];
  indicatorsEvaluated: boolean;
  results: ResultRow[];
  reviewRows: ReviewRowSummary[];
  selectedState: string;
  sources: SourceSummary[];
  voteMethodLayers: VoteMethodLayer[];
};

type MapMode = WorkspaceMapMode;
type MapPan = { x: number; y: number };
const CountyVoteMap = dynamic(() => import("./county-vote-map").then(mod => mod.CountyVoteMap));
const PrecinctDetailMap = dynamic(() => import("./precinct-detail-map").then(mod => mod.PrecinctDetailMap));

function updateExplorerUrl(key: "fips" | "mode", value: string | null) {
  const url = new URL(window.location.href);
  if (value) {
    url.searchParams.set(key, value);
  } else {
    url.searchParams.delete(key);
  }
  if (key === "fips" || value === "votes-3d") url.searchParams.delete("unit");
  if (key === "mode" && value !== "method") url.searchParams.delete("method");
  if (key === "mode" && value !== "votes-3d") url.searchParams.delete("race");
  window.history.replaceState(null, "", url);
  notifyWorkspaceContextChange(
    key === "mode"
      ? { mode: value as MapMode | null }
      : { fips: value },
  );
}


type FeatureCollection = {
  features: GeoFeature[];
  type: "FeatureCollection";
};

type SupplementalMapOverlay = {
  caveats: string[];
  indicators: AnalysisIndicator[];
  indicatorsEvaluated: boolean;
  label: string;
  reconciliation: {
    excludedNonGeographicRow?: {
      total?: number;
    };
    legacyMappedReviewRows?: number;
  };
  rows: ResultRow[];
  source: {
    authority: string;
    bundleUrl: string;
    sourceWorkbook: string;
  };
};

type SourceDrawerPayload = {
  authority: string;
  caveats: string[];
  category: string;
  confidence: string;
  endpoint: string;
  localArtifact: string;
  parser: string;
  reportIssueHref: string;
  sourceId: string;
  sourceUrl: string;
  status: string;
  title: string;
};
const githubIssueUrl = "https://github.com/Camreyn/civicresultmaps/issues/new";
const geoBaseUrl =
  "https://raw.githubusercontent.com/Camreyn/civicresultmaps/main/data";
const mapViewBox = { height: 560, width: 960 };
const mapZoomStep = 0.35;
const mapMaxZoom = 3;
const mapPanStep = 72;

function buildSourceReportIssueHref(state: string, sourceId: string) {
  const params = new URLSearchParams({
    issue_type: "Source provenance",
    labels: "data-review",
    source_id: sourceId,
    state,
    template: "data-review.yml",
    title: `[Source issue] ${state} ${sourceId}`,
    what_looks_wrong: "Describe the source URL, artifact, parser, status, caveat, or row link that should be reviewed.",
  });

  return `${githubIssueUrl}?${params.toString()}`;
}

function geoJsonPath(state: string) {
  if (state === "AK") {
    return "ak-house-districts.geojson";
  }

  return `${state.toLowerCase()}-counties.geojson`;
}

function verifiedVotingAreaPath(state: string) {
  return `verifiedvoting-${state.toLowerCase()}-2024-equipment-areas.geojson`;
}


function isNonGeographicResultRow(state: string, name: string) {
  const normalized = normalizeName(name);
  return (
    (state === "ME" && normalized === "STATEUOCAVA") ||
    (state === "MO" && normalized === "KANSASCITY") ||
    (state === "RI" && normalized === "FEDERALPRECINCTS")
  );
}

function flattenPositions(coordinates: unknown): number[][] {
  if (!Array.isArray(coordinates)) {
    return [];
  }

  if (
    coordinates.length >= 2 &&
    typeof coordinates[0] === "number" &&
    typeof coordinates[1] === "number"
  ) {
    return [coordinates as number[]];
  }

  return coordinates.flatMap((item) => flattenPositions(item));
}

function mapCoordinate(state: string, [lon, lat]: number[]) {
  if (state === "AK" && lon > 0) {
    return [lon - 360, lat];
  }

  return [lon, lat];
}

function polygonRings(feature: GeoFeature): number[][][] {
  if (feature.geometry.type === "Polygon") {
    return feature.geometry.coordinates as number[][][];
  }

  return (feature.geometry.coordinates as number[][][][]).flat();
}

type MapBounds = {
  maxX: number;
  maxY: number;
  minX: number;
  minY: number;
  referenceLatitude: number;
};

function longitudeScale(referenceLatitude: number) {
  const scale = Math.cos((referenceLatitude * Math.PI) / 180);
  return Number.isFinite(scale) && scale > 0.1 ? scale : 1;
}

function projectedLongitude(lon: number, bounds: MapBounds) {
  return lon * longitudeScale(bounds.referenceLatitude);
}

function mapFit(bounds: MapBounds) {
  const width = bounds.maxX - bounds.minX || 1;
  const height = bounds.maxY - bounds.minY || 1;
  const scale = Math.min(920 / width, 520 / height);
  return {
    offsetX: (mapViewBox.width - width * scale) / 2,
    offsetY: (mapViewBox.height - height * scale) / 2,
    scale,
  };
}

function makePath(state: string, rings: number[][][], bounds: MapBounds) {
  const { offsetX, offsetY, scale } = mapFit(bounds);

  return rings
    .map((ring) =>
      ring
        .map((coordinate, index) => {
          const [lon, lat] = mapCoordinate(state, coordinate);
          const projectedX = projectedLongitude(lon, bounds);
          const x = offsetX + (projectedX - bounds.minX) * scale;
          const y = offsetY + (bounds.maxY - lat) * scale;
          return `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
        })
        .join(" ")
        .concat(" Z"),
    )
    .join(" ");
}

function projectPoint([lon, lat]: number[], bounds: MapBounds) {
  const { offsetX, offsetY, scale } = mapFit(bounds);
  const projectedX = projectedLongitude(lon, bounds);

  return {
    x: offsetX + (projectedX - bounds.minX) * scale,
    y: offsetY + (bounds.maxY - lat) * scale,
  };
}

function centroid(state: string, feature: GeoFeature, bounds: MapBounds) {
  const positions = flattenPositions(feature.geometry.coordinates).map((coordinate) =>
    mapCoordinate(state, coordinate),
  );
  const lon = average(positions.map(([x]) => x));
  const lat = average(positions.map(([, y]) => y));
  return projectPoint([lon, lat], bounds);
}

function average(values: number[]) {
  const finite = values.filter(Number.isFinite);
  return finite.length ? finite.reduce((sum, value) => sum + value, 0) / finite.length : 0;
}

function coordinateBounds(points: number[][]): MapBounds {
  if (!points.length) {
    return { maxX: 1, maxY: 1, minX: 0, minY: 0, referenceLatitude: 0 };
  }

  const referenceLatitude = average(points.map(([, lat]) => lat));
  const scale = longitudeScale(referenceLatitude);

  return points.reduce(
    (bounds, [lon, lat]) => {
      const projectedX = lon * scale;
      return {
        ...bounds,
        maxX: Math.max(bounds.maxX, projectedX),
        maxY: Math.max(bounds.maxY, lat),
        minX: Math.min(bounds.minX, projectedX),
        minY: Math.min(bounds.minY, lat),
      };
    },
    {
      maxX: Number.NEGATIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
      minX: Number.POSITIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      referenceLatitude,
    },
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function clampPan(pan: MapPan, zoom: number) {
  if (zoom <= 1) {
    return { x: 0, y: 0 };
  }

  const maxX = ((zoom - 1) * mapViewBox.width) / 2;
  const maxY = ((zoom - 1) * mapViewBox.height) / 2;
  return {
    x: clamp(pan.x, -maxX, maxX),
    y: clamp(pan.y, -maxY, maxY),
  };
}

const securityLegend = [
  { color: "#f97316", label: "Loaded official county detail" },
  { color: "#fbbf24", label: "Later public-source tracker" },
  { color: "#c084fc", label: "Earlier Election Day compilation" },
  { color: "#2c302e", label: "No loaded matching county record" },
] as const;


function formatMethodShare(row: VoteMethodAggregate | undefined) {
  const share = methodShare(row);
  return share == null ? "Unavailable" : `${share.toFixed(2)}%`;
}

function securitySourceLabel(row: SecurityIncidentSummary) {
  if (row.sourceTier === "official") return "Official county record";
  if (row.sourceStatus === "research_compilation") return "Later public-source tracker";
  if (row.sourceStatus === "supplemental_earlier_compilation") return "Earlier Election Day compilation";
  return "Supplemental compilation";
}

function securitySummary(rows: SecurityIncidentSummary[]) {
  return securityIncidentSummaryText(rows);
}


export function ResultsExplorer({ countyVoteRaces, ...props }: ResultsExplorerProps) {
  const [mapMode, setMapMode] = useState<MapMode>(props.initialMapMode ?? "winner");
  const [flatFips, setFlatFips] = useState(props.initialFips);
  if (mapMode === "votes-3d") {
    return <section className="results-explorer" aria-label={`${props.selectedState} result explorer`} data-crm-state={props.selectedState} data-crm-year={props.electionYear}>
      <div className="panel map-panel" data-tour="map-panel">
        <div className="panel-header">
          <div><h2>3D county votes</h2><span>County and county-equivalent results</span></div>
          <button type="button" onClick={() => {
            setFlatFips(new URL(window.location.href).searchParams.get("fips") ?? undefined);
            setMapMode("winner"); updateExplorerUrl("mode", "winner");
          }}>Return to flat map</button>
        </div>
        <CountyVoteMap dataRevision={props.dataRevision} key={props.selectedState + props.electionYear} state={props.selectedState} year={props.electionYear} races={countyVoteRaces} sources={props.sources} />
      </div>
    </section>;
  }
  return <FlatResultsExplorer {...props} initialFips={flatFips} mapMode={mapMode} setMapMode={setMapMode} />;
}

function FlatResultsExplorer({
  countyLabel,
  dataRevision,
  equipmentRows,
  securityIncidents,
  electionYear,
  indicators,
  indicatorsEvaluated,
  initialFips,
  mapMode,
  setMapMode,
  results,
  reviewRows,
  selectedState,
  sources,
  voteMethodLayers,
}: Omit<ResultsExplorerProps, "countyVoteRaces"> & { mapMode: MapMode; setMapMode: (mode: MapMode) => void }) {
  const [features, setFeatures] = useState<GeoFeature[]>([]);
  const [equipmentFeatures, setEquipmentFeatures] = useState<GeoFeature[]>([]);
  const [supplementalOverlay, setSupplementalOverlay] = useState<SupplementalMapOverlay | null>(null);
  const [equipmentGeoStatus, setEquipmentGeoStatus] = useState<"error" | "loading" | "ready">("loading");
  const [geoStatus, setGeoStatus] = useState<"error" | "loading" | "ready">("loading");
  const [mapPan, setMapPan] = useState<MapPan>({ x: 0, y: 0 });
  const [mapZoom, setMapZoom] = useState(1);
  const search = useSearchParams();
  const requestedUnit = search.has("fips") ? null : search.get("unit");
  const [requestedMethod, setSelectedVoteMethod] = useState(search.get("method") ?? "in_person_early");
  const [preview, setSelectedMapName] = useState<MapSelection | null>(null);
  const [pin, setPin] = useState<MapSelection | null>(null);
  const selectedMapName = preview?.name ?? null;
  const pinnedMapName = pin?.name ?? null;
  const [focusIndex, setFocusIndex] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const detailsToggle = useRef<HTMLButtonElement>(null);
  const [isPanning, setIsPanning] = useState(false);
  const mapWrapRef = useRef<HTMLDivElement | null>(null);
  const mapSvgRef = useRef<SVGSVGElement | null>(null);
  const mapDragRef = useRef<{
    lastX: number;
    lastY: number;
    moved: boolean;
    pointerId: number;
    startX: number;
    startY: number;
  } | null>(null);
  const suppressMapClickRef = useRef(false);
  const yearCandidates = candidateNamesForYear(electionYear);

  const statewideResult = results.find((row) => row.level === "state");
  const stateLevelOnlyResults = results.length > 0 && results.every((row) => row.level === "state");
  const supplementalMapAvailable =
    selectedState === "AK" && stateLevelOnlyResults && Boolean(supplementalOverlay?.rows.length);
  const usingSupplementalMap = supplementalMapAvailable && mapMode !== "equipment" && mapMode !== "security";
  const mapResults = usingSupplementalMap ? supplementalOverlay?.rows ?? [] : results;
  const mapIndicators = usingSupplementalMap ? supplementalOverlay?.indicators ?? [] : indicators;

  useEffect(() => {
    const controller = new AbortController();
    setGeoStatus("loading");
    setSelectedMapName(null);
    setPin(null);
    setMapPan({ x: 0, y: 0 });
    setMapZoom(1);

    if (hasBaseResultGeometry(selectedState)) {
      fetch(`${geoBaseUrl}/${geoJsonPath(selectedState)}`, {
        signal: controller.signal,
      })
        .then((response) => {
          if (!response.ok) {
            throw new Error(`GeoJSON request failed with ${response.status}`);
          }

          return response.json() as Promise<FeatureCollection>;
        })
        .then((collection) => {
          setFeatures(collection.features ?? []);
          setGeoStatus("ready");
        })
        .catch((error) => {
          if (error.name !== "AbortError") {
            setFeatures([]);
            setGeoStatus("error");
          }
        });
    } else {
      setFeatures([]);
      setGeoStatus("ready");
    }

    return () => controller.abort();
  }, [electionYear, selectedState]);

  useEffect(() => {
    const controller = new AbortController();
    setSupplementalOverlay(null);

    if (electionYear !== 2024 || selectedState !== "AK") {
      return () => controller.abort();
    }

    fetch(`${geoBaseUrl}/ak-2024-legacy-house-district-overlay.json`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Supplemental overlay request failed with ${response.status}`);
        }

        return response.json() as Promise<SupplementalMapOverlay>;
      })
      .then((overlay) => setSupplementalOverlay(overlay))
      .catch((error) => {
        if (error.name !== "AbortError") {
          setSupplementalOverlay(null);
        }
      });

    return () => controller.abort();
  }, [electionYear, selectedState]);

  const resolveMapRow = useMemo(() => mapResultIndex(mapResults), [mapResults]);
  useEffect(() => {
    const row = requestedUnit
      ? sharedUnit(mapResults, requestedUnit)
      : initialFips && results.find(result => resultCountyFips(result) === initialFips);
    if (row) {
      const selected = { name: row.jurisdictionName, tag: requestedUnit ? null : `county:${initialFips}` };
      setSelectedMapName(selected);
      setPin(selected);
    }
  }, [initialFips, mapResults, requestedUnit, results]);

  const mapIndicatorsByName = useMemo(() => {
    const map = new Map<string, AnalysisIndicator[]>();
    for (const indicator of mapIndicators) {
      map.set(normalizeName(indicator.jurisdictionName), [
        ...(map.get(normalizeName(indicator.jurisdictionName)) ?? []),
        indicator,
      ]);
    }
    return map;
  }, [mapIndicators]);

  const mapIndicatorsByTag = useMemo(() => {
    const map = new Map<string, AnalysisIndicator[]>();
    for (const indicator of mapIndicators) {
      if (!indicator.jurisdictionTag) continue;
      map.set(indicator.jurisdictionTag, [
        ...(map.get(indicator.jurisdictionTag) ?? []),
        indicator,
      ]);
    }
    return map;
  }, [mapIndicators]);
  const { indicatorsByTag, indicatorsByName, forRow: indicatorsForRow } = useMemo(
    () => indexResultIndicators(indicators), [indicators],
  );

  const sourceById = useMemo(
    () => resultSources(sources, selectedState, electionYear),
    [sources, selectedState, electionYear],
  );

  const usingVerifierGeometry = mapMode === "equipment" && equipmentFeatures.length > 0;
  const activeFeatures = usingVerifierGeometry ? equipmentFeatures : features;
  const activeGeoStatus =
    mapMode === "equipment"
      ? equipmentFeatures.length > 0
        ? "ready"
        : equipmentGeoStatus === "loading"
          ? "loading"
          : geoStatus
      : geoStatus;
  const activeGeometrySource = usingVerifierGeometry
    ? "Verified Voting GIS areas"
    : usingSupplementalMap
      ? "State House District boundaries"
      : "county boundaries";
  const showAdvisoryMarkers = mapMode !== "equipment" && mapMode !== "security";
  const baseGeometryUnavailable = geoStatus === "error" || (geoStatus === "ready" && features.length === 0);
  const equipmentGeometryAvailable = equipmentGeoStatus === "ready" && equipmentFeatures.length > 0;
  const resultGeometryRequiredModes = new Set<MapMode>(["winner", "margin", "volume", "method"]);
  const mapModeOptions = useMemo(() => {
    const options: Array<{ label: string; mode: MapMode }> = [
      { label: "Winner", mode: "winner" },
      { label: "Margin", mode: "margin" },
      { label: "Votes", mode: "volume" },
      { label: "3D votes", mode: "votes-3d" },
      { label: "Method", mode: "method" },
      { label: "Equipment", mode: "equipment" },
    ];
    if (securityIncidents.length) {
      options.push({ label: "Security", mode: "security" });
    }
    return options;
  }, [securityIncidents.length]);

  const bounds = useMemo(() => {
    const points = activeFeatures.flatMap((feature) =>
      flattenPositions(feature.geometry.coordinates).map((coordinate) =>
        mapCoordinate(selectedState, coordinate),
      ),
    );
    return coordinateBounds(points);
  }, [activeFeatures, selectedState]);

  // Boundary paths do not change on focus, hover, selection, pan or zoom.
  const shapes = useMemo(() => activeFeatures.map(feature => ({
    feature,
    path: makePath(selectedState, polygonRings(feature), bounds),
    point: centroid(selectedState, feature, bounds),
  })), [activeFeatures, bounds, selectedState]);

  const maxTotalVotes = useMemo(
    () => mapResults.reduce((max, row) => Math.max(max, row.totalVotes), 0),
    [mapResults],
  );
  const voteMethodOptions = voteMethodLayers;

  const selectedVoteMethod = voteMethodOptions.find(option => option.method === requestedMethod)?.method
    ?? voteMethodOptions[0]?.method ?? "";

  const voteMethodByCounty = useMemo(
    () => new Map(voteMethodLayers.find(layer => layer.method === selectedVoteMethod)?.counties),
    [selectedVoteMethod, voteMethodLayers],
  );
  const equipmentByCounty = useMemo(() => {
    const rows = new Map<string, EquipmentRowSummary>();
    for (const row of equipmentRows) {
      rows.set(normalizeName(row.jurisdictionName), row);
    }
    return rows;
  }, [equipmentRows]);
  const securityIncidentsByTag = useMemo(() => {
    const rows = new Map<string, SecurityIncidentSummary[]>();
    for (const row of securityIncidents) {
      if (row.reportingGrain !== "county") continue;
      const current = rows.get(row.jurisdictionTag);
      if (current) current.push(row);
      else rows.set(row.jurisdictionTag, [row]);
    }
    return rows;
  }, [securityIncidents]);
  const securityIncidentsByCounty = useMemo(() => {
    const rows = new Map<string, SecurityIncidentSummary[]>();
    for (const row of securityIncidents) {
      if (row.reportingGrain !== "county") continue;
      const key = normalizeName(row.county);
      const current = rows.get(key);
      if (current) current.push(row);
      else rows.set(key, [row]);
    }
    return rows;
  }, [securityIncidents]);
  const statewideSecurityIncidents = useMemo(
    () => securityIncidents.filter((row) => row.reportingGrain === "statewide_unspecified"),
    [securityIncidents],
  );
  const statewideSecurityTotals = useMemo(
    () => summarizeSecurityIncidents(statewideSecurityIncidents),
    [statewideSecurityIncidents],
  );
  const statewideSecuritySource = statewideSecurityIncidents[0];
  const countySecurityIncidentCount = securityIncidents.length - statewideSecurityIncidents.length;
  const equipmentLegend = useMemo(() => {
    const groups = new Map<string, { color: string; count: number; label: string; warnings: number }>();
    for (const row of equipmentRows) {
      const label = equipmentGroupLabel(row);
      const current = groups.get(label) ?? {
        color: equipmentFill(row, undefined),
        count: 0,
        label,
        warnings: 0,
      };
      current.count += 1;
      current.warnings += row.uniformityWarningRequired ? 1 : 0;
      groups.set(label, current);
    }

    return Array.from(groups.values())
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, 8);
  }, [equipmentRows]);
  const selectedVoteMethodLabel =
    voteMethodOptions.find((option) => option.method === selectedVoteMethod)?.label ?? "Vote method";
  const maxVoteMethodShare = Math.max(
    1,
    ...Array.from(voteMethodByCounty.values()).map((row) => methodShare(row) ?? 0),
  );

  const selection = activeMapSelection(
    pin, preview, stateLevelOnlyResults && statewideResult ? { name: statewideResult.jurisdictionName } : null,
  );
  const selectedMapResult = selection ? resolveMapRow(selection) : undefined;
  const activeMapName = selectedMapResult?.jurisdictionName ?? selection?.name ?? null;
  const selectedMapIndicators = activeMapName
    ? (selectedMapResult?.jurisdictionTag
        ? mapIndicatorsByTag.get(selectedMapResult.jurisdictionTag) ?? indicatorsByTag.get(selectedMapResult.jurisdictionTag)
        : undefined)
      ?? mapIndicatorsByName.get(normalizeName(activeMapName))
      ?? indicatorsByName.get(normalizeName(activeMapName))
      ?? []
    : [];
  const selectedMapIndicatorSummary = summarizeIndicatorScopes(selectedMapIndicators);
  const selectedIndicatorLabel = indicatorsEvaluated
    ? formatIndicatorScopeSummary(selectedMapIndicatorSummary)
    : "Advisory indicators not evaluated";
  const selectedMapVoteMethod = activeMapName
    ? voteMethodByCounty.get(normalizeName(resultNameForFeature(selectedState, activeMapName)))
    : undefined;
  const selectedMapEquipment = activeMapName
    ? equipmentByCounty.get(normalizeName(resultNameForFeature(selectedState, activeMapName)))
    : undefined;
  const selectedMapSecurityIncidents = activeMapName
    ? (selectedMapResult?.jurisdictionTag
        ? securityIncidentsByTag.get(selectedMapResult.jurisdictionTag)
        : undefined) ?? securityIncidentsByCounty.get(normalizeName(activeMapName)) ?? []
    : [];
  const selectedMapReadout =
    mapMode === "security"
      ? selectedMapSecurityIncidents.length
        ? securitySummary(selectedMapSecurityIncidents)
        : statewideSecurityTotals.rowCount
          ? `${threatCountText(statewideSecurityTotals)} reported at state level; county not specified`
          : "No loaded county record"
      : mapMode === "equipment"
      ? selectedMapEquipment
        ? equipmentGroupLabel(selectedMapEquipment)
        : "No joined equipment row"
      : selectedMapResult
        ? `${outcomeText(selectedMapResult)} - ${selectedMapResult.totalVotes.toLocaleString()} votes`
        : activeMapName ? "No joined result" : "Winner, margin, and review flags appear here.";
  const selectedSource = selectedMapResult ? sourceById.get(selectedMapResult.sourceId) : undefined;
  const selectedSupplementalSource =
    selectedMapResult?.sourceId === "ak-2024-legacy-house-district-overlay" ? supplementalOverlay?.source : undefined;
  const selectedSourceDrawer: SourceDrawerPayload | null = selectedSource
    ? {
        authority: selectedSource.authority,
        caveats: [selectedSource.timestampBasis, selectedSource.confidence].filter(Boolean),
        category: selectedSource.category,
        confidence: selectedSource.confidence,
        endpoint: `/api/sources?state=${selectedState}&year=${electionYear}`,
        localArtifact: selectedSource.localArtifact || "Local artifact not recorded",
        parser: selectedSource.parser || "Parser not recorded",
        reportIssueHref: buildSourceReportIssueHref(selectedState, selectedSource.id),
        sourceId: selectedSource.id,
        sourceUrl: selectedSource.sourceUrl,
        status: selectedSource.status,
        title: selectedSource.title,
      }
    : selectedSupplementalSource && selectedMapResult
      ? {
          authority: selectedSupplementalSource.authority,
          caveats: supplementalOverlay?.caveats ?? ["Supplemental overlay source; does not replace certified native statewide result."],
          category: "supplemental_map_overlay",
          confidence: "legacy supplemental",
          endpoint: `/api/sources?state=${selectedState}&year=${electionYear}`,
          localArtifact: selectedSupplementalSource.sourceWorkbook,
          parser: "legacy overlay loader",
          reportIssueHref: buildSourceReportIssueHref(selectedState, selectedMapResult.sourceId),
          sourceId: selectedMapResult.sourceId,
          sourceUrl: selectedSupplementalSource.bundleUrl,
          status: "candidate",
          title: selectedSupplementalSource.sourceWorkbook,
        }
      : selectedMapResult
        ? {
            authority: "Source not linked",
            caveats: ["source not linked: this row exposes a sourceId, but the current source API payload did not include a matching source record."],
            category: "source not linked",
            confidence: "unmatched sourceId",
            endpoint: `/api/sources?state=${selectedState}&year=${electionYear}`,
            localArtifact: "Not recorded",
            parser: "Not recorded",
            reportIssueHref: buildSourceReportIssueHref(selectedState, selectedMapResult.sourceId),
            sourceId: selectedMapResult.sourceId,
            sourceUrl: "",
            status: "source not linked",
            title: selectedMapResult.sourceId,
          }
        : null;

  const pinnedMapResult = pin ? selectedMapResult : undefined;
  const pinnedCountyGeoid = resultCountyFips(pinnedMapResult) ?? null;
  const pinnedMapIndicators = pinnedMapName
    ? (pinnedMapResult?.jurisdictionTag
        ? mapIndicatorsByTag.get(pinnedMapResult.jurisdictionTag) ?? indicatorsByTag.get(pinnedMapResult.jurisdictionTag)
        : undefined)
      ?? mapIndicatorsByName.get(normalizeName(pinnedMapName))
      ?? indicatorsByName.get(normalizeName(pinnedMapName))
      ?? []
    : [];

  const mapJoinStats = useMemo(() => {
    const joined = new Set<ResultRow>();
    const missingResults: string[] = [];
    for (const feature of features) {
      const name = resultNameForFeature(selectedState, featureName(feature));
      const row = resolveMapRow({ name, tag: featureJurisdictionTag(feature) });
      if (!row) missingResults.push(name);
      else if (!isNonGeographicResultRow(selectedState, row.jurisdictionName)) joined.add(row);
    }
    const unmappedRows = mapResults
      .filter(row => !isNonGeographicResultRow(selectedState, row.jurisdictionName) && !joined.has(row))
      .map(row => row.jurisdictionName)
      .sort((a, b) => a.localeCompare(b));
    missingResults.sort((a, b) => a.localeCompare(b));
    return { joinedRows: joined.size, missingResults, unmappedRows };
  }, [features, mapResults, resolveMapRow, selectedState]);

  const resultBoundaryGeometryUnavailable =
    baseGeometryUnavailable ||
    (stateLevelOnlyResults && !supplementalMapAvailable) ||
    (geoStatus === "ready" && features.length > 0 && results.length > 0 && mapJoinStats.joinedRows === 0);

  const hasMapJoinWarnings =
    !resultBoundaryGeometryUnavailable &&
    features.length > 0 &&
    geoStatus === "ready" &&
    (mapJoinStats.missingResults.length > 0 || mapJoinStats.unmappedRows.length > 0);

  // Keep the automatic equipment fallback when no result boundaries join.
  // A working county map needs no second GeoJSON download.
  const needsEquipmentFallback = mapMode !== "security" && !supplementalMapAvailable &&
    (results.length === 0 || resultBoundaryGeometryUnavailable);
  const needsEquipmentGeometry = electionYear === 2024 && equipmentRows.length > 0 &&
    (mapMode === "equipment" || needsEquipmentFallback);

  useEffect(() => {
    if (!needsEquipmentGeometry || equipmentGeoStatus !== "loading") return;
    const controller = new AbortController();
    fetch(`${geoBaseUrl}/${verifiedVotingAreaPath(selectedState)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Verifier area GeoJSON request failed with ${response.status}`);
        }

        return response.json() as Promise<FeatureCollection>;
      })
      .then((collection) => {
        if (controller.signal.aborted) return;
        setEquipmentFeatures(collection.features ?? []);
        setEquipmentGeoStatus("ready");
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setEquipmentFeatures([]);
          setEquipmentGeoStatus("error");
        }
      });
    return () => controller.abort();
  }, [equipmentGeoStatus, needsEquipmentGeometry, selectedState]);

  useEffect(() => {
    if (mapMode !== "equipment" && needsEquipmentFallback && equipmentGeometryAvailable) {
      setMapMode("equipment");
      updateExplorerUrl("mode", "equipment");
    }
  }, [equipmentGeometryAvailable, mapMode, needsEquipmentFallback, setMapMode]);

  useEffect(() => {
    if ((mapMode === "security" && securityIncidents.length === 0) ||
        (mapMode === "equipment" && (electionYear !== 2024 || !equipmentRows.length))) {
      setMapMode("winner");
      updateExplorerUrl("mode", "winner");
    }
  }, [electionYear, equipmentRows.length, mapMode, securityIncidents.length, setMapMode]);

  useEffect(() => {
    setMapPan((current) => clampPan(current, mapZoom));
  }, [mapZoom]);

  const mapTransform = `translate(${mapViewBox.width / 2 + mapPan.x} ${mapViewBox.height / 2 + mapPan.y}) scale(${mapZoom}) translate(${-mapViewBox.width / 2} ${-mapViewBox.height / 2})`;

  const zoomMap = useCallback((nextZoom: number, anchor?: MapPan) => {
    setMapZoom((currentZoom) => {
      const clampedZoom = Number(clamp(nextZoom, 1, mapMaxZoom).toFixed(2));
      if (clampedZoom === currentZoom) {
        return currentZoom;
      }

      setMapPan((currentPan) => {
        if (!anchor) {
          return clampPan(currentPan, clampedZoom);
        }

        const center = { x: mapViewBox.width / 2, y: mapViewBox.height / 2 };
        const ratio = clampedZoom / currentZoom;
        return clampPan(
          {
            x: anchor.x - center.x - ratio * (anchor.x - center.x - currentPan.x),
            y: anchor.y - center.y - ratio * (anchor.y - center.y - currentPan.y),
          },
          clampedZoom,
        );
      });

      return clampedZoom;
    });
  }, []);

  const panMap = (delta: MapPan) => {
    setMapPan((current) =>
      clampPan(
        {
          x: current.x + delta.x,
          y: current.y + delta.y,
        },
        mapZoom,
      ),
    );
  };

  const resetMapView = () => {
    setMapPan({ x: 0, y: 0 });
    setMapZoom(1);
  };

  const svgPointFromClient = (element: SVGSVGElement, clientX: number, clientY: number) => {
    const rect = element.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * mapViewBox.width,
      y: ((clientY - rect.top) / rect.height) * mapViewBox.height,
    };
  };

  useEffect(() => {
    if (activeGeoStatus !== "ready" || activeFeatures.length === 0) {
      return;
    }

    const wrap = mapWrapRef.current;
    const svg = mapSvgRef.current;
    if (!wrap || !svg) {
      return;
    }

    const handleNativeWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const direction = event.deltaY > 0 ? -1 : 1;
      zoomMap(mapZoom + direction * mapZoomStep, svgPointFromClient(svg, event.clientX, event.clientY));
    };

    wrap.addEventListener("wheel", handleNativeWheel, { passive: false });
    return () => {
      wrap.removeEventListener("wheel", handleNativeWheel);
    };
  }, [activeFeatures.length, activeGeoStatus, mapZoom, zoomMap]);

  const handleMapPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || mapZoom <= 1) {
      return;
    }

    mapDragRef.current = {
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
    };
  };

  const handleMapPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const drag = mapDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const deltaX = ((event.clientX - drag.lastX) / rect.width) * mapViewBox.width;
    const deltaY = ((event.clientY - drag.lastY) / rect.height) * mapViewBox.height;
    const movedPixels = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (mapZoom > 1 && movedPixels > 4) {
      if (!drag.moved) {
        setIsPanning(true);
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      drag.moved = true;
      panMap({ x: deltaX, y: deltaY });
    }
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
  };

  const finishMapPointer = (event: PointerEvent<SVGSVGElement>) => {
    const drag = mapDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    suppressMapClickRef.current = drag.moved;
    mapDragRef.current = null;
    setIsPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (drag.moved) {
      window.setTimeout(() => {
        suppressMapClickRef.current = false;
      }, 0);
    }
  };

  const selectMapMode = (mode: MapMode) => {
    if (mode !== mapMode) recordAction("layer_change");
    setMapMode(mode);
    updateExplorerUrl("mode", mode);
  };

  const inspectJurisdiction = (name: string, tag?: string | null) => {
    const row = resolveMapRow({ name, tag });
    const selected = { name: row?.jurisdictionName ?? name, tag };
    setSelectedMapName(selected);
    setPin(selected);
    setCollapsed(false);
    const fips = resultCountyFips(row) ?? null;
    if (fips) recordAction("county_select");
    updateExplorerUrl("fips", fips);
  };

  const clearPinnedJurisdiction = () => {
    setSelectedMapName(null);
    setPin(null);
    setCollapsed(false);
    updateExplorerUrl("fips", null);
  };

  return (
    <section className="results-explorer" aria-label={`${selectedState} result explorer`} data-crm-state={selectedState} data-crm-year={electionYear}>
      <div className="panel map-panel" role="region" data-tour="map-panel" aria-label={`${selectedState} county map`}>
        <div className="panel-header">
          <div>
            <h2>{countyLabel} Map</h2>
            <span>
              {activeGeoStatus === "ready"
                ? mapMode === "security"
                  ? `${activeFeatures.length} ${activeGeometrySource}, ${countySecurityIncidentCount} county records${statewideSecurityIncidents.length ? ` plus ${statewideSecurityIncidents.length} statewide-only record${statewideSecurityIncidents.length === 1 ? "" : "s"}` : ""}`
                  : indicatorsEvaluated
                    ? `${activeFeatures.length} ${activeGeometrySource}, ${mapIndicators.length} advisory review flags`
                    : `${activeFeatures.length} ${activeGeometrySource}, advisory indicators not evaluated`
                : activeGeoStatus === "loading"
                  ? "Loading repository GeoJSON"
                  : "Map geometry unavailable"}
            </span>
          </div>
          <div className="header-actions">
            <Eli5>
              Choose a layer, then click one area to inspect its votes or source-linked administration context. Security
              incidents stay separate from results and advisory review flags.
            </Eli5>
            <span className="status-pill">{selectedState}</span>
          </div>
        </div>
        <div className="map-control-row" role="group" data-tour="map-controls" aria-label="Map display controls">
          <div className="mode-control" role="group" aria-label="Map display mode">
            {mapModeOptions.map(({ mode, label }) => (
              <button
                aria-pressed={mapMode === mode}
                data-tour={mode === "method" ? "method-mode-button" : mode === "security" ? "security-mode-button" : undefined}
                disabled={
                  (resultGeometryRequiredModes.has(mode as MapMode) && (resultBoundaryGeometryUnavailable || mapResults.length === 0)) ||
                  (mode === "method" && (electionYear !== 2024 || voteMethodLayers.length === 0)) ||
                  (mode === "equipment" && (electionYear !== 2024 || equipmentRows.length === 0 || (equipmentGeoStatus !== "loading" && !equipmentGeometryAvailable))) ||
                  (mode === "security" && (electionYear !== 2024 || baseGeometryUnavailable))
                }
                key={mode}
                onClick={() => selectMapMode(mode as MapMode)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          <div className="map-readout">
            <strong>{activeMapName ?? "Select a boundary to see results"}</strong>
            {activeMapName && <span>{selectedMapReadout}</span>}
            <span id="map-keyboard-help">Use arrow keys to move and Enter to select.</span>
            <a href="#workspace-results">Go to results table</a>
          </div>
        </div>
        {mapMode === "method" && (
          <div className="map-method-control" data-tour="vote-method-layer">
            <label htmlFor="map-vote-method">Method layer</label>
            <select
              id="map-vote-method"
              onChange={(event) => {
                recordAction("layer_change");
                setSelectedVoteMethod(event.target.value);
              }}
              value={selectedVoteMethod}
            >
              {voteMethodOptions.map((option) => (
                <option key={option.method} value={option.method}>
                  {option.label}
                </option>
              ))}
            </select>
            <span>
              {activeMapName
                ? `${selectedVoteMethodLabel}: ${formatMethodShare(selectedMapVoteMethod)}`
                : "County shading aggregates EAC participation-method rows where needed."}
            </span>
          </div>
        )}
        {mapMode === "equipment" && (
          <div className="map-method-control equipment-map-note" data-tour="equipment-layer">
            <label>Equipment layer</label>
            <span>
              County shading uses Verified Voting Verifier area geometry and jurisdiction rows when available. Treat it
              as administration context, not proof every precinct or ballot mode used one identical setup.
            </span>
          </div>
        )}
        {mapMode === "security" && (
          <div className="map-method-control equipment-map-note" data-tour="security-layer">
            <label>Security incidents</label>
            <span>
              County shading shows partial, official-source Election Day incident records. Unshaded means no county
              record is loaded, not that no incident occurred. {securityCountExplanation} These records are not
              evidence of fraud or misconduct. {" "}
              <a className="security-national-link" href="/security">
                View the nationwide map and source report.
              </a>
            </span>
          </div>
        )}
        {usingSupplementalMap ? (
          <div className="map-warning" role="status">
            <strong>Supplemental House District overlay</strong>
            <span>
              This map uses the legacy official-ENR House District aggregation: {supplementalOverlay?.rows.length ?? 0} mapped districts and {supplementalOverlay?.indicators.length ?? 0} advisory overlay flags. The native certified result remains statewide; HD99/non-geographic votes are excluded from this map.
            </span>
          </div>
        ) : mapMode !== "security" && stateLevelOnlyResults ? (
          <div className="map-warning" role="status">
            <strong>Statewide result loaded</strong>
            <span>
              Certified results and advisory flags are loaded at statewide scope. Boundary-level Winner, Margin, Votes,
              and Method maps need joinable county or district result rows before they can be shown.
            </span>
          </div>
        ) : mapMode !== "security" && results.length === 0 && equipmentGeometryAvailable ? (
          <div className="map-warning" role="status">
            <strong>Certified results not loaded yet</strong>
            <span>
              Winner, Margin, Votes, Method, advisory flags, and directional screening need certified result rows.
              Showing the Verified Voting equipment GIS layer when selected.
            </span>
          </div>
        ) : baseGeometryUnavailable && equipmentGeometryAvailable ? (
          <div className="map-warning" role="status">
            <strong>Result geometry not loaded yet</strong>
            <span>
              Winner, Margin, Votes, and Method need base county/result geometry for this state. Showing the Verified
              Voting equipment GIS layer instead.
            </span>
          </div>
        ) : null}
        {mapMode !== "security" && mapMode !== "equipment" && hasMapJoinWarnings && (
          <div className="map-warning" role="status">
            <strong>Map join needs review</strong>
            <span>
              {mapJoinStats.missingResults.length} boundaries lack result rows;{" "}
              {mapJoinStats.unmappedRows.length} result rows are not on the map.
            </span>
          </div>
        )}
        <div className="map-wrap" ref={mapWrapRef} id="workspace-map" data-zoomed={mapZoom > 1} tabIndex={-1}>
          <div className="map-zoom-controls" role="group" aria-label="Map view controls">
            <div className="map-pan-controls" role="group" aria-label="Map pan controls">
              <button
                aria-label="Pan map up"
                disabled={mapZoom <= 1}
                onClick={() => panMap({ x: 0, y: mapPanStep })}
                title="Pan up"
                type="button"
              >
                <ArrowUp aria-hidden size={14} />
              </button>
              <button
                aria-label="Pan map left"
                disabled={mapZoom <= 1}
                onClick={() => panMap({ x: mapPanStep, y: 0 })}
                title="Pan left"
                type="button"
              >
                <ArrowLeft aria-hidden size={14} />
              </button>
              <button
                aria-label="Reset map view"
                disabled={mapZoom === 1 && mapPan.x === 0 && mapPan.y === 0}
                onClick={resetMapView}
                title="Reset view"
                type="button"
              >
                <RotateCcw aria-hidden size={14} />
              </button>
              <button
                aria-label="Pan map right"
                disabled={mapZoom <= 1}
                onClick={() => panMap({ x: -mapPanStep, y: 0 })}
                title="Pan right"
                type="button"
              >
                <ArrowRight aria-hidden size={14} />
              </button>
              <button
                aria-label="Pan map down"
                disabled={mapZoom <= 1}
                onClick={() => panMap({ x: 0, y: -mapPanStep })}
                title="Pan down"
                type="button"
              >
                <ArrowDown aria-hidden size={14} />
              </button>
            </div>
            <div className="map-zoom-buttons" role="group" aria-label="Map zoom controls">
              <button
                aria-label="Zoom in"
                disabled={mapZoom >= mapMaxZoom}
                onClick={() => zoomMap(mapZoom + mapZoomStep)}
                title="Zoom in"
                type="button"
              >
                <ZoomIn aria-hidden size={16} />
              </button>
              <button
                aria-label="Zoom out"
                disabled={mapZoom <= 1}
                onClick={() => zoomMap(mapZoom - mapZoomStep)}
                title="Zoom out"
                type="button"
              >
                <ZoomOut aria-hidden size={16} />
              </button>
              <span>{Math.round(mapZoom * 100)}%</span>
            </div>
          </div>
          {activeGeoStatus === "ready" && activeFeatures.length > 0 ? (
            <svg
              className={`county-map ${isPanning ? "is-panning" : ""}`}
              data-tour="county-map"
              onPointerCancel={finishMapPointer}
              onPointerDown={handleMapPointerDown}
              onPointerMove={handleMapPointerMove}
              onPointerUp={finishMapPointer}
              ref={mapSvgRef}
              role="group"
              aria-describedby="map-keyboard-help"
              viewBox={`0 0 ${mapViewBox.width} ${mapViewBox.height}`}
            >
              <title>
                {selectedState}{" "}
                {mapMode === "equipment"
                  ? "Verified Voting equipment area"
                  : mapMode === "security"
                    ? "source-linked security incident"
                    : "county presidential result"} map
              </title>
              <g transform={mapTransform}>
              {shapes.map(({ feature, point, path }, featureIndex) => {
                const name = featureName(feature);
                const boundaryName = resultNameForFeature(selectedState, name);
                const tag = featureJurisdictionTag(feature);
                const row = resolveMapRow({ name: boundaryName, tag });
                const resultName = row?.jurisdictionName ?? boundaryName;
                const methodRow = voteMethodByCounty.get(normalizeName(resultName));
                const equipmentRow = equipmentByCounty.get(normalizeName(resultName));
                const featureTag = tag ?? row?.jurisdictionTag ?? null;
                const countySecurityIncidents =
                  (featureTag ? securityIncidentsByTag.get(featureTag) : undefined) ?? securityIncidentsByCounty.get(normalizeName(resultName)) ?? [];
                const countyIndicators = (row?.jurisdictionTag ? mapIndicatorsByTag.get(row.jurisdictionTag) : undefined)
                  ?? mapIndicatorsByName.get(normalizeName(resultName))
                  ?? [];
                const countyIndicatorSummary = summarizeIndicatorScopes(countyIndicators);
                const countyIndicatorText = mapMode !== "security" && countyIndicators.length
                  ? formatIndicatorScopeSummary(countyIndicatorSummary)
                  : "";
                const featureResultText = mapMode === "security"
                  ? securitySummary(countySecurityIncidents)
                  : row
                    ? outcomeText(row, "percent")
                    : "No joined result";
                const featureAriaLabel = [name, featureResultText, countyIndicatorText].filter(Boolean).join(", ");
                const isSelected = selectedMapName && normalizeName(selectedMapName) === normalizeName(resultName);
                const isPinned = tag && pin?.tag ? tag === pin.tag : pinnedMapName && normalizeName(pinnedMapName) === normalizeName(resultName);
                return (
                  <g key={`${selectedState}-${mapMode}-${name}-${featureIndex}`}>
                    <path
                      aria-pressed={Boolean(isPinned)}
                      data-crm-map-jurisdiction={row?.jurisdictionCode}
                      aria-label={featureAriaLabel}
                      className={isPinned ? "map-shape pinned" : isSelected ? "map-shape selected" : "map-shape"}
                      d={path}
                      fill={countyFill(
                        row,
                        mapMode,
                        maxTotalVotes,
                        methodRow,
                        equipmentRow,
                        feature,
                        maxVoteMethodShare,
                        countySecurityIncidents,
                      )}
                      onClick={(event) => {
                        if (suppressMapClickRef.current) {
                          event.preventDefault();
                          return;
                        }
                        inspectJurisdiction(resultName, tag);
                      }}
                      onBlur={() => {
                        if (!pinnedMapName) setSelectedMapName(null);
                      }}
                      onFocus={() => {
                        setFocusIndex(featureIndex);
                        if (!pinnedMapName) setSelectedMapName({ name: resultName, tag });
                      }}
                      onKeyDown={(event) => {
                        const next = boundaryKeyIndex(event.key, featureIndex, shapes.length);
                        if (next !== null) {
                          event.preventDefault();
                          mapSvgRef.current?.querySelectorAll<SVGPathElement>(".map-shape")[next]?.focus();
                        } else if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          inspectJurisdiction(resultName, tag);
                        }
                      }}
                      onMouseEnter={() => {
                        if (!pinnedMapName) setSelectedMapName({ name: resultName, tag });
                      }}
                      onMouseLeave={() => {
                        if (!pinnedMapName) setSelectedMapName(null);
                      }}
                      role="button"
                      stroke="#101112"
                      strokeWidth="1"
                      tabIndex={featureIndex === Math.min(focusIndex, shapes.length - 1) ? 0 : -1}
                    >
                      <title>
                        {name}:{" "}
                        {mapMode === "security"
                          ? securitySummary(countySecurityIncidents)
                          : mapMode === "method"
                            ? `${selectedVoteMethodLabel} ${formatMethodShare(methodRow)}`
                            : mapMode === "equipment"
                              ? equipmentRow
                                ? equipmentGroupLabel(equipmentRow)
                                : equipmentFeatureGroupLabel(feature) || "No equipment row"
                              : row
                                ? outcomeText(row)
                                : "No result row"}
                        {mapMode !== "security" && countyIndicators.length
                          ? `; ${countyIndicatorText}`
                          : ""}
                      </title>
                    </path>
                    {showAdvisoryMarkers && countyIndicators.length > 0 && (
                      <g aria-hidden className="map-flag-marker">
                        <circle cx={point.x.toFixed(2)} cy={point.y.toFixed(2)} r="9" />
                        <text x={point.x.toFixed(2)} y={point.y.toFixed(2)}>
                          {countyIndicators.length}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
              </g>
            </svg>
          ) : (
            <div className="map-empty">
              {activeGeoStatus === "loading" ? "Loading map geometry..." : "Map geometry is not available yet."}
            </div>
          )}
        </div>
        <div className="map-legend" role="group" aria-label="Map legend">
          {mapMode === "security" ? (
            <div className="equipment-map-legend" aria-label="Security incident record legend">
              {securityLegend.map((item) => (
                <span className="equipment-legend-item" key={item.label}>
                  <i aria-hidden style={{ background: item.color }} />
                  {item.label}
                </span>
              ))}
            </div>
          ) : mapMode === "equipment" ? (
            <div className="equipment-map-legend" aria-label="Equipment vendor and system legend">
              {equipmentLegend.map((item) => (
                <span className="equipment-legend-item" key={item.label}>
                  <i aria-hidden style={{ background: item.color }} />
                  {item.label}
                  <small>{item.count.toLocaleString()}</small>
                </span>
              ))}
            </div>
          ) : mapMode === "method" ? (
            <div className="margin-scale-legend method-scale-legend" aria-label="Vote method share color scale">
              <div className="method-scale-bar" aria-hidden />
              <div className="margin-scale-labels">
                <span>Lower {selectedVoteMethodLabel}</span>
                <span>Higher {selectedVoteMethodLabel}</span>
              </div>
            </div>
          ) : mapMode !== "volume" && (
            <div className="margin-scale-legend" aria-label="Winner margin color scale">
              <div className="margin-scale-bar" aria-hidden />
              <div className="margin-scale-labels">
                <span>Strong {yearCandidates.dem} Win</span>
                <span>Weak {yearCandidates.dem} Win</span>
                <span>Weak {yearCandidates.rep} Win</span>
                <span>Strong {yearCandidates.rep} Win</span>
              </div>
            </div>
          )}
          {mapMode !== "security" && <span className="legend-item legend-volume">Vote volume</span>}
          {mapMode !== "security" && <span className="legend-item legend-missing">No joined result</span>}
          {mapMode !== "security" && <span className="legend-item legend-flag">Indicator count</span>}
          {mapMode === "volume" && <span className="legend-note">Gold intensity shows total vote volume.</span>}
          {mapMode === "method" && (
            <span className="legend-note">Method layer is participation method, not candidate vote by method.</span>
          )}
          {mapMode === "equipment" && (
            <span className="legend-note">
              Equipment layer uses Verified Voting GIS areas when available; inspect a shape for source and uniformity notes.
            </span>
          )}
          {mapMode === "security" && (
            <span className="legend-note">
              Orange shows a loaded official county record, not a comparable incident count, advisory flag, or vote change.
            </span>
          )}
          {usingSupplementalMap && (
            <span className="legend-note">
              Supplemental AK overlay excludes the non-geographic HD99 bucket and does not replace the native statewide certified result.
            </span>
          )}
          {mapMode !== "security" && (
            <span className="legend-note">
              {indicatorsEvaluated
                ? "Badge numbers count individual advisory indicators. One boundary can contain more than one calculation scope."
                : "Advisory indicators are not evaluated for this state-year because same-grain comparison rows are not loaded."}
            </span>
          )}
          {mapMode !== "security" && selectedMapIndicators.length > 0 && (
            <span className="legend-note">
              {formatIndicatorScopeSummary(selectedMapIndicatorSummary)} selected
            </span>
          )}
        </div>
        <aside
          className="jurisdiction-drawer"
          data-tour="jurisdiction-drawer"
          aria-label="Selected jurisdiction details"
          onKeyDown={event => {
            if (event.key !== "Escape" || event.defaultPrevented || collapsed || !detailsToggle.current?.offsetWidth) return;
            event.preventDefault();
            setCollapsed(true);
            detailsToggle.current.focus();
          }}
        >
          {pinnedMapName && (
            <button
              className="jurisdiction-toggle"
              ref={detailsToggle}
              aria-expanded={!collapsed}
              aria-controls="jurisdiction-content"
              onClick={() => setCollapsed(value => !value)}
              type="button"
            >
              <span>
                <strong>{pinnedMapName}</strong>
                <span>{selectedMapReadout}</span>
              </span>
              {collapsed ? "Show details" : "Hide details"}
              <ChevronDown aria-hidden size={16} />
            </button>
          )}
          <div id="jurisdiction-content" className="jurisdiction-content" data-collapsed={collapsed}>
          <div className="drawer-helper">
            <Eli5>
              This box is the receipt for the place you clicked. It shows the records used by the selected layer and
              keeps source-linked security incidents separate from votes and advisory flags.
            </Eli5>
          </div>
          <div>
            <div className="drawer-selection-header">
              <div>
                <span className="section-label">Selected Jurisdiction</span>
                <h3>{activeMapName ?? "Select a boundary"}</h3>
              </div>
              {pinnedMapName && (
                <button className="drawer-clear-selection" onClick={clearPinnedJurisdiction} type="button">
                  <X aria-hidden size={14} />
                  Clear selection
                </button>
              )}
            </div>
            <p>
              {mapMode === "security"
                ? selectedMapSecurityIncidents.length
                  ? `${securitySummary(selectedMapSecurityIncidents)} Open the source record below for scope and caveats.`
                  : statewideSecurityTotals.rowCount
                    ? `No county record is loaded here. ${threatCountText(statewideSecurityTotals)} were reported only at the state level and are not assigned to this county.`
                    : "No county record is loaded here. This does not establish that no incident occurred."
                : selectedMapResult
                  ? `${outcomeText(selectedMapResult, "votes")}.`
                  : activeMapName ? "No joined result for this boundary." : "Click a county, district, or reporting boundary to inspect vote totals, review indicators, and source provenance."}
            </p>
          </div>
          {pinnedCountyGeoid && (
            <a className="drawer-profile-link" href={mapProfileHref(pinnedCountyGeoid, electionYear, mapMode)}>
              Open county profile <ArrowRight aria-hidden size={15} />
            </a>
          )}
          {pinnedMapResult && (
            <div id="selected-result-sharing" tabIndex={-1}>
              <ResultSharing
                href={mapResultHref(pinnedMapResult, electionYear, mapMode, selectedVoteMethod)}
                revision={dataRevision}
                results={[citeMapRow(pinnedMapResult, selectedSource ?? (selectedSupplementalSource && {
                  authority: selectedSupplementalSource.authority,
                  title: selectedSupplementalSource.sourceWorkbook,
                  sourceUrl: selectedSupplementalSource.bundleUrl,
                }), selectedSupplementalSource ? "Supplemental map overlay, not a county result." : undefined)]}
              />
            </div>
          )}
          {selectedMapResult && mapMode !== "security" && (
            <>
              <dl className="jurisdiction-stats" data-crm-drawer-jurisdiction={selectedMapResult.jurisdictionCode}>
                <div>
                  <dt>{yearCandidates.dem}</dt>
                  <dd data-crm-field="demVotes">{selectedMapResult.votes[yearCandidates.dem]?.toLocaleString() ?? "Unavailable"}</dd>
                </div>
                <div>
                  <dt>{yearCandidates.rep}</dt>
                  <dd data-crm-field="repVotes">{selectedMapResult.votes[yearCandidates.rep]?.toLocaleString() ?? "Unavailable"}</dd>
                </div>
                <div>
                  <dt>Total</dt>
                  <dd data-crm-field="totalVotes">{selectedMapResult.totalVotes.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>Indicators</dt>
                  <dd
                    aria-label={selectedIndicatorLabel}
                    className="indicator-count-summary"
                    title={selectedIndicatorLabel}
                  >
                    {indicatorsEvaluated ? (
                      <>
                        <strong>{selectedMapIndicatorSummary.indicatorCount}</strong>
                        <small>
                          &middot; {selectedMapIndicatorSummary.scopeCount}{" "}
                          {selectedMapIndicatorSummary.scopeCount === 1 ? "scope" : "scopes"}
                        </small>
                      </>
                    ) : "Not evaluated"}
                  </dd>
                </div>
                <div>
                  <dt>{selectedVoteMethodLabel}</dt>
                  <dd>{formatMethodShare(selectedMapVoteMethod)}</dd>
                </div>
                <div>
                  <dt>Equipment</dt>
                  <dd>{selectedMapEquipment?.vendor || "N/A"}</dd>
                </div>
              </dl>
              {selectedMapEquipment && (
                <div className="drawer-source">
                  <strong>{selectedMapEquipment.systemName || selectedMapEquipment.vendor}</strong>
                  <span>
                    {selectedMapEquipment.standardSystem || "Standard system not recorded"} / {" "}
                    {selectedMapEquipment.tabulation || "Tabulation not recorded"}
                  </span>
                  <span>
                    Accessible: {selectedMapEquipment.accessibleSystem || "Not recorded"} / Poll book:{" "}
                    {selectedMapEquipment.pollBookSystem || "Not recorded"}
                  </span>
                  <span>{selectedMapEquipment.uniformityNote}</span>
                  {selectedMapEquipment.configurationSignals.length > 0 && (
                    <span>{selectedMapEquipment.configurationSignals.join("; ")}</span>
                  )}
                  {selectedMapEquipment.sourceUrl && (
                    <a data-action-link="source" href={selectedMapEquipment.sourceUrl} rel="noreferrer" target="_blank">
                      <ExternalLink aria-hidden size={14} />
                      Open equipment source
                    </a>
                  )}
                </div>
              )}
              <div className="drawer-source">
                <strong>{selectedSource?.title ?? selectedSupplementalSource?.sourceWorkbook ?? selectedMapResult.sourceId}</strong>
                <span>{selectedSource?.authority ?? selectedSupplementalSource?.authority ?? "Source record not matched in this API response."}</span>
                {(selectedSource?.sourceUrl ?? selectedSupplementalSource?.bundleUrl) && (
                  <a data-action-link="source" href={selectedSource?.sourceUrl ?? selectedSupplementalSource?.bundleUrl} rel="noreferrer" target="_blank">
                    <ExternalLink aria-hidden size={14} />
                    Open source
                  </a>
                )}
              </div>
              <ResultSourceChain key={`${selectedMapResult.year}-${selectedMapResult.office}-${selectedMapResult.level}-${selectedMapResult.jurisdictionCode}-${JSON.stringify(selectedMapResult.votes)}`} result={selectedMapResult} />
              {selectedSourceDrawer && (
                <details className="source-drawer-panel" data-tour="source-drawer" open>
                  <summary>Source Drawer</summary>
                  <dl>
                    <div>
                      <dt>Authority</dt>
                      <dd>{selectedSourceDrawer.authority}</dd>
                    </div>
                    <div>
                      <dt>URL</dt>
                      <dd>
                        {selectedSourceDrawer.sourceUrl ? (
                          <a data-action-link="source" href={selectedSourceDrawer.sourceUrl} rel="noreferrer" target="_blank">
                            Open source
                          </a>
                        ) : (
                          "source not linked"
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Local artifact</dt>
                      <dd>{selectedSourceDrawer.localArtifact}</dd>
                    </div>
                    <div>
                      <dt>Parser</dt>
                      <dd>{selectedSourceDrawer.parser}</dd>
                    </div>
                    <div>
                      <dt>Category</dt>
                      <dd>{selectedSourceDrawer.category}</dd>
                    </div>
                    <div>
                      <dt>Confidence</dt>
                      <dd>{selectedSourceDrawer.confidence}</dd>
                    </div>
                    <div>
                      <dt>Status</dt>
                      <dd>{selectedSourceDrawer.status}</dd>
                    </div>
                    <div>
                      <dt>Related API endpoint</dt>
                      <dd>{selectedSourceDrawer.endpoint}</dd>
                    </div>
                  </dl>
                  <div className="source-drawer-caveats">
                    <strong>Caveats</strong>
                    {selectedSourceDrawer.caveats.map((caveat) => (
                      <span key={caveat}>{caveat}</span>
                    ))}
                  </div>
                  <a className="secondary-link" href={selectedSourceDrawer.reportIssueHref} rel="noreferrer" target="_blank">
                    Report source issue
                  </a>
                </details>
              )}
              <div className="drawer-indicators">
                {selectedMapIndicators.length ? (
                  selectedMapIndicators.map((indicator) => {
                    const scope = presentIndicatorScope(indicator);
                    return (
                      <article key={indicator.id}>
                        <div className="indicator-card-heading">
                          <span className="indicator-pill">! {indicator.label}</span>
                          <span className="indicator-scope-kind">{scope.kind}</span>
                        </div>
                        <strong className="indicator-scope-name">Scope: {scope.name}</strong>
                        <strong>{indicator.summary}</strong>
                        <small>{indicator.detail}</small>
                      </article>
                    );
                  })
                ) : (
                                    <span className="no-indicator">
                    {indicatorsEvaluated
                      ? "No advisory indicators crossed a threshold for this jurisdiction."
                      : "Advisory indicators are not evaluated for this state-year."}
                  </span>
                )}
              </div>
            </>
          )}
          {mapMode === "security" && (
            <div className="drawer-indicators" aria-label="Source-linked security incident records">
              {(selectedMapSecurityIncidents.length > 0 || statewideSecurityTotals.rowCount > 0) && (
                <p className="security-count-note">
                  {securityCountExplanation}
                </p>
              )}
              {statewideSecuritySource && (
                <article className="drawer-source">
                  <strong>Statewide count - county not specified</strong>
                  <span>{threatCountText(statewideSecurityTotals)}</span>
                  <span>
                    These threats are included in state and national totals but are not assigned to this or any other
                    county polygon.
                  </span>
                  <span>
                    {statewideSecuritySource.sourceAuthority}: {statewideSecuritySource.sourceTitle}
                  </span>
                  <a data-action-link="source" href={statewideSecuritySource.sourceUrl} rel="noreferrer" target="_blank">
                    <ExternalLink aria-hidden size={14} />
                    Open statewide count source
                  </a>
                </article>
              )}
              {selectedMapSecurityIncidents.length ? (
                selectedMapSecurityIncidents.map((incident) => (
                  <article className="drawer-source" key={incident.id}>
                    <strong>{incident.eventTypeLabel} - {incident.eventDate}</strong>
                    <span>{securitySourceLabel(incident)}</span>
                    <span>{incident.disruptionLabel}</span>
                    <span>{affectedLocationText(summarizeSecurityIncidents([incident]))}</span>
                    <span>{threatCountText(summarizeSecurityIncidents([incident]))}</span>
                    <span>{threatCountBasisText(incident.threatCountBasis)}</span>
                    <span>{incident.sourceAuthority}: {incident.sourceTitle}</span>
                    {incident.namedLocations.length > 0 && <span>Named locations: {incident.namedLocations.join("; ")}</span>}
                    <span>{incident.caveat}</span>
                    <a data-action-link="source" href={incident.sourceUrl} rel="noreferrer" target="_blank">
                      <ExternalLink aria-hidden size={14} />
                      Open incident source
                    </a>
                    {incident.threatCountSourceUrl && incident.threatCountSourceUrl !== incident.sourceUrl && (
                      <a data-action-link="source" href={incident.threatCountSourceUrl} rel="noreferrer" target="_blank">
                        <ExternalLink aria-hidden size={14} />
                        Open threat-count source
                      </a>
                    )}
                    {incident.supportingSourceUrls
                      .filter((url) => url !== incident.sourceUrl && url !== incident.threatCountSourceUrl)
                      .map((url, index) => (
                        <a data-action-link="source" href={url} key={url} rel="noreferrer" target="_blank">
                          <ExternalLink aria-hidden size={14} />
                          Open cited public report {index + 1}
                        </a>
                      ))}
                  </article>
                ))
              ) : (
                <span className="no-indicator">
                  No incident row is loaded for this county; unknown coverage is not treated as no incident.
                </span>
              )}
            </div>
          )}
          </div>
        </aside>
      </div>

      <div id="local-detail">
        {pinnedCountyGeoid ? (
          <PrecinctDetailMap
            electionYear={electionYear}
            parentGeoid={pinnedCountyGeoid}
            parentName={pinnedMapResult?.jurisdictionName ?? null}
            selectedState={selectedState}
          />
        ) : (
          <p className="pending">Pin a county to check for reviewed precinct detail for this election.</p>
        )}
      </div>

      <ResultsTable
        selectedState={selectedState}
        countyLabel={countyLabel}
        yearCandidates={yearCandidates}
        results={results}
        reviewRows={reviewRows}
        indicatorsEvaluated={indicatorsEvaluated}
        indicatorsForRow={indicatorsForRow}
        sourceById={sourceById}
        selectedMapName={selectedMapName}
        pinnedMapName={pinnedMapName}
        pinnedMapResult={pinnedMapResult}
        pinnedMapIndicators={pinnedMapIndicators}
        inspectJurisdiction={inspectJurisdiction}
        clearPinnedJurisdiction={clearPinnedJurisdiction}
        showSharing={() => setCollapsed(false)}
      />
    </section>
  );
}
